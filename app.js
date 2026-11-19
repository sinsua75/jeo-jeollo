require('dotenv').config();
const express = require('express');
const db = require('./db');

const app = express();
app.set('view engine', 'ejs');            // 화면 템플릿으로 EJS 사용
app.set('views', './views');              // 화면 파일 위치
app.use(express.static('public'));        // css, 이미지 폴더
app.use(express.urlencoded({ extended: false })); // 후기 폼(POST) 값을 읽기 위한 설정

// 화면(ejs)에서 별점을 ★☆로 그려주는 함수
app.locals.stars = (n) => {
  const full = Math.round(n || 0);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
};

// 절 목록에 "대표 소원 태그"를 붙여주는 함수 (temple_wishes + wishes 조회)
async function attachWishTags(temples) {
  if (temples.length === 0) return temples;
  const ids = temples.map((t) => t.temple_id);
  const [rows] = await db.query(
    `SELECT tw.temple_id, w.wish_id, w.name
     FROM temple_wishes tw
     JOIN wishes w ON tw.wish_id = w.wish_id
     WHERE tw.temple_id IN (?)`,
    [ids]
  );
  temples.forEach((t) => {
    t.wishes = rows.filter((r) => r.temple_id === t.temple_id);
  });
  return temples;
}

// 절 + 지역 + 평균 평점 + 후기 수 (메인, 소원 결과에서 같이 쓰는 SELECT)
const TEMPLE_CARD_SQL = `
  SELECT t.temple_id, t.name, t.description, t.image_url, t.address,
         r.name AS region,
         ROUND(AVG(rv.rating), 1) AS avg_rating,
         COUNT(rv.review_id)      AS review_count
  FROM temples t
  JOIN regions r        ON t.region_id  = r.region_id
  LEFT JOIN reviews rv  ON t.temple_id  = rv.temple_id
`;
const TEMPLE_CARD_GROUP = `
  GROUP BY t.temple_id, t.name, t.description, t.image_url, t.address, r.name
`;

// 1. 메인: 소원 목록 + 많이 찾은 절
app.get('/', async (req, res) => {
  const regionId = Number(req.query.region) || null;
  const [wishes] = await db.query('SELECT wish_id, name, description FROM wishes');
  const [regions] = await db.query('SELECT region_id, name FROM regions ORDER BY region_id');
  // 지역을 고르거나 더보기(?all=1)를 누르면 전부, 아니면 많이 찾은 4곳
  const showAll = req.query.all === '1';
  const where = regionId ? 'WHERE t.region_id = ? ' : '';
  const limit = (regionId || showAll) ? '' : ' LIMIT 4';
  const [temples] = await db.query(
    TEMPLE_CARD_SQL + where + TEMPLE_CARD_GROUP +
    'ORDER BY review_count DESC, t.temple_id' + limit,
    regionId ? [regionId] : []
  );
  await attachWishTags(temples);
  const [[counts]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM regions) AS region_count,
            (SELECT COUNT(*) FROM temples) AS temple_count`
  );
  // 지금 가장 많이 찾는 소원 = 연결된 절이 가장 많은 소원
  const [[topWish]] = await db.query(
    `SELECT w.name FROM wishes w
     JOIN temple_wishes tw ON w.wish_id = tw.wish_id
     GROUP BY w.wish_id, w.name ORDER BY COUNT(*) DESC LIMIT 1`
  );
  res.render('index', { wishes, temples, counts, topWish, regions, regionId, showAll, title: '저 절로 | 내 소원, 어느 절로 가야 이뤄질까?' });
});

// 2. 소원 선택 -> 그 소원으로 유명한 절 목록 (?region=지역번호 로 지역 필터)
app.get('/wish/:id', async (req, res) => {
  const [[wish]] = await db.query('SELECT wish_id, name, description FROM wishes WHERE wish_id = ?', [req.params.id]);
  if (!wish) return res.status(404).send('없는 소원이에요.');

  const regionId = req.query.region ? Number(req.query.region) : null;
  const params = [wish.wish_id];
  let regionFilter = '';
  if (regionId) {
    regionFilter = 'AND t.region_id = ?';
    params.push(regionId);
  }

  const [temples] = await db.query(
    TEMPLE_CARD_SQL +
    `WHERE t.temple_id IN (SELECT temple_id FROM temple_wishes WHERE wish_id = ?) ${regionFilter}` +
    TEMPLE_CARD_GROUP + 'ORDER BY t.temple_id',
    params
  );
  await attachWishTags(temples);

  // 지역 필터 버튼용: 이 소원의 절이 있는 지역만
  const [regions] = await db.query(
    `SELECT DISTINCT r.region_id, r.name
     FROM temple_wishes tw
     JOIN temples t ON tw.temple_id = t.temple_id
     JOIN regions r ON t.region_id  = r.region_id
     WHERE tw.wish_id = ?
     ORDER BY r.region_id`,
    [wish.wish_id]
  );
  res.render('wish', { wish, temples, regions, regionId, title: `${wish.name} 절 찾기 | 저 절로` });
});

// 3. 절 상세: 장소별 소원·방법 + 후기
app.get('/temple/:id', async (req, res) => {
  const [rows] = await db.query(
    TEMPLE_CARD_SQL + 'WHERE t.temple_id = ?' + TEMPLE_CARD_GROUP,
    [req.params.id]
  );
  if (rows.length === 0) return res.status(404).send('없는 절이에요.');
  const temple = (await attachWishTags(rows))[0];

  const [spotRows] = await db.query(
    `SELECT s.spot_id, s.name AS spot, s.description, w.name AS wish, sw.how_to
     FROM spots s
     LEFT JOIN spot_wishes sw ON s.spot_id  = sw.spot_id
     LEFT JOIN wishes w       ON sw.wish_id = w.wish_id
     WHERE s.temple_id = ?
     ORDER BY s.spot_id`,
    [temple.temple_id]
  );
  // 같은 장소의 여러 소원을 한 덩어리로 묶기
  const spots = [];
  spotRows.forEach((r) => {
    let spot = spots.find((s) => s.spot_id === r.spot_id);
    if (!spot) {
      spot = { spot_id: r.spot_id, name: r.spot, description: r.description, items: [] };
      spots.push(spot);
    }
    if (r.wish) spot.items.push({ wish: r.wish, how_to: r.how_to });
  });

  const [reviews] = await db.query(
    `SELECT nickname, content, rating, created_at
     FROM reviews WHERE temple_id = ? ORDER BY created_at DESC, review_id DESC`,
    [temple.temple_id]
  );
  res.render('temple', { temple, spots, reviews, kakaoKey: process.env.KAKAO_JS_KEY, error: req.query.error, title: `${temple.name} | 저 절로` });
});

// 4. 후기 작성
app.post('/temple/:id/review', async (req, res) => {
  const { nickname, content } = req.body;
  const rating = Number(req.body.rating);
  const id = req.params.id;

  if (!nickname || !nickname.trim() || !content || !content.trim() || !(rating >= 1 && rating <= 5)) {
    return res.redirect(`/temple/${id}?error=1#review-form`);
  }
  await db.query(
    'INSERT INTO reviews (temple_id, nickname, content, rating) VALUES (?, ?, ?, ?)',
    [id, nickname.trim().slice(0, 30), content.trim(), rating]
  );
  res.redirect(`/temple/${id}#reviews`);
});

// 5. 이름 이야기
app.get('/about', (req, res) => {
  res.render('about', { title: '저 절로 이름 이야기 | 저 절로' });
});

app.listen(process.env.PORT, () => {
  console.log(`http://localhost:${process.env.PORT}`);
});
