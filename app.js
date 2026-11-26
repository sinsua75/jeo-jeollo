// ============================================================
// 저 절로 - 소원별 절 추천 서비스 (Node.js + Express + EJS + MySQL)
// 흐름: 브라우저 요청 -> 라우트(app.get/post) -> SQL로 DB 조회 -> EJS 화면에 값 전달 -> HTML 응답
//
// [이 파일 한눈에 보기]
//  18~27줄    기본 설정 (라이브러리, EJS, 폼 읽기)
//  29~34줄    별점 함수 stars()
//  36~53줄    절에 소원 태그 붙이는 함수 attachWishTags()
//  55~71줄    절 카드 공통 SQL (평균 평점, 후기 수)
//  73~100줄    1. 메인 페이지  GET /
//  102~136줄    2. 소원 결과    GET /wish/:id
//  138~179줄    3. 절 상세      GET /temple/:id
//  181~198줄    4. 후기 작성    POST /temple/:id/review   (Create)
//  200~204줄    5. 이름 이야기  GET /about
//  206~268줄    6. 관리자 기능  /admin (후기 삭제, 절 수정, 절 삭제)  (Update, Delete)
//  270~273줄    서버 실행
// ============================================================
// [18~27줄] 기본 설정: .env 읽기 -> express, db 가져오기 -> 서버(app) 만들기 -> 화면/정적파일/폼 설정
require('dotenv').config();               // .env 파일의 값(DB 비밀번호, 카카오 키, 관리자 키)을 process.env로 읽어옴
const express = require('express');
const db = require('./db');               // db.js에서 만든 MySQL 연결 풀

const app = express();
app.set('view engine', 'ejs');            // 화면 템플릿으로 EJS 사용
app.set('views', './views');              // 화면 파일 위치
app.use(express.static('public'));        // css, 이미지 폴더
app.use(express.urlencoded({ extended: false })); // 후기 폼(POST) 값을 읽기 위한 설정 -> req.body로 접근

// [29~34줄] 별점 함수: 평균 평점 숫자를 ★☆ 글자로 바꿔줌
// 화면(ejs)에서 별점을 ★☆로 그려주는 함수 (app.locals에 넣으면 모든 ejs에서 stars()로 쓸 수 있음)
app.locals.stars = (n) => {
  const full = Math.round(n || 0);        // 평균 평점을 반올림해서 채울 별 개수로 사용 (null이면 0)
  return '★'.repeat(full) + '☆'.repeat(5 - full);
};

// [36~53줄] 절 목록에 대표 소원 태그(재물운, 합격운 ...)를 붙이는 함수
// 절 목록에 "대표 소원 태그"를 붙여주는 함수 (temple_wishes + wishes 조회)
// 절마다 쿼리를 날리면 느려지니까(N+1 문제), 절 id를 모아서 한 번에 조회한다
async function attachWishTags(temples) {
  if (temples.length === 0) return temples;
  const ids = temples.map((t) => t.temple_id);
  const [rows] = await db.query(
    `SELECT tw.temple_id, w.wish_id, w.name
     FROM temple_wishes tw
     JOIN wishes w ON tw.wish_id = w.wish_id
     WHERE tw.temple_id IN (?)`,          // ? 자리에 배열이 들어가면 (1,2,3)으로 펼쳐짐
    [ids]
  );
  temples.forEach((t) => {
    t.wishes = rows.filter((r) => r.temple_id === t.temple_id); // 각 절에 자기 소원만 골라 붙임
  });
  return temples;
}

// [55~71줄] 공통 SQL: 절 + 지역 + 평균 평점 + 후기 수 (메인, 소원 결과, 절 상세가 같이 씀)
// - JOIN regions: 절의 지역 이름을 가져오기 위해 (3NF로 분리한 테이블)
// - LEFT JOIN reviews: 후기가 없는 절도 목록에 나와야 하니까 (JOIN이면 빠짐)
// - 평균 평점은 저장하지 않고 AVG()로 계산 (후기가 늘 때마다 값이 어긋나지 않게)
const TEMPLE_CARD_SQL = `
  SELECT t.temple_id, t.name, t.description, t.image_url, t.address,
         r.name AS region,
         ROUND(AVG(rv.rating), 1) AS avg_rating,
         COUNT(rv.review_id)      AS review_count
  FROM temples t
  JOIN regions r        ON t.region_id  = r.region_id
  LEFT JOIN reviews rv  ON t.temple_id  = rv.temple_id
`;
// 집계함수(AVG, COUNT)를 쓰면 나머지 컬럼은 전부 GROUP BY에 적어야 함 (MySQL ONLY_FULL_GROUP_BY)
const TEMPLE_CARD_GROUP = `
  GROUP BY t.temple_id, t.name, t.description, t.image_url, t.address, r.name
`;

// [73~100줄] 1. 메인 페이지 (GET /): 소원 목록, 지역 칩, 절 카드(기본 4곳 / 지역 필터 / 더보기), TODAY 소원
// 1. 메인: 소원 목록 + 많이 찾은 절
app.get('/', async (req, res) => {
  const regionId = Number(req.query.region) || null;   // ?region=7 -> 7, 없거나 숫자가 아니면 null
  const [wishes] = await db.query('SELECT wish_id, name, description FROM wishes');
  const [regions] = await db.query('SELECT region_id, name FROM regions ORDER BY region_id');
  // 지역을 고르거나 더보기(?all=1)를 누르면 전부, 아니면 많이 찾은 4곳
  const showAll = req.query.all === '1';
  const where = regionId ? 'WHERE t.region_id = ? ' : '';     // 지역 필터: 지역을 골랐을 때만 WHERE 추가
  const limit = (regionId || showAll) ? '' : ' LIMIT 4';      // 기본은 4곳만
  const [temples] = await db.query(
    TEMPLE_CARD_SQL + where + TEMPLE_CARD_GROUP +
    'ORDER BY review_count DESC, t.temple_id' + limit,        // 후기 많은 순, 같으면 번호 순
    regionId ? [regionId] : []                                // ? 자리에 들어갈 값 (SQL 인젝션 방지)
  );
  await attachWishTags(temples);
  const [[counts]] = await db.query(                          // [[...]] = 결과 한 줄만 꺼내기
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

// [102~136줄] 2. 소원 결과 (GET /wish/:id): 그 소원과 연결된 절 목록 + 지역 필터
// 2. 소원 선택 -> 그 소원으로 유명한 절 목록 (?region=지역번호 로 지역 필터)
app.get('/wish/:id', async (req, res) => {
  const [[wish]] = await db.query('SELECT wish_id, name, description FROM wishes WHERE wish_id = ?', [req.params.id]);
  if (!wish) return res.status(404).send('없는 소원이에요.');   // 없는 번호로 접근하면 404

  const regionId = req.query.region ? Number(req.query.region) : null;
  const params = [wish.wish_id];
  let regionFilter = '';
  if (regionId) {
    regionFilter = 'AND t.region_id = ?';
    params.push(regionId);               // ? 순서대로 params에 값을 쌓는다
  }

  const [temples] = await db.query(
    TEMPLE_CARD_SQL +
    // 서브쿼리: temple_wishes에서 이 소원과 연결된 절 번호만 골라서 그 절만 조회
    `WHERE t.temple_id IN (SELECT temple_id FROM temple_wishes WHERE wish_id = ?) ${regionFilter}` +
    TEMPLE_CARD_GROUP + 'ORDER BY t.temple_id',
    params
  );
  await attachWishTags(temples);

  // 지역 필터 버튼용: 이 소원의 절이 있는 지역만 (DISTINCT로 중복 지역 제거)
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

// [138~179줄] 3. 절 상세 (GET /temple/:id): 절 정보, 기도 장소(장소별 소원+방법), 후기 목록, 카카오 지도 키
// 3. 절 상세: 장소별 소원·방법 + 후기
app.get('/temple/:id', async (req, res) => {
  const [rows] = await db.query(
    TEMPLE_CARD_SQL + 'WHERE t.temple_id = ?' + TEMPLE_CARD_GROUP,
    [req.params.id]
  );
  if (rows.length === 0) return res.status(404).send('없는 절이에요.');
  const temple = (await attachWishTags(rows))[0];

  // 장소 + 장소별 소원/방법 (spots - spot_wishes - wishes 3개 테이블 조인)
  // LEFT JOIN: 소원이 아직 연결 안 된 장소도 나오게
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
  // (조인하면 "장소 1개 x 소원 N개"가 N줄로 나오기 때문에 JS에서 장소별로 합친다)
  const spots = [];
  spotRows.forEach((r) => {
    let spot = spots.find((s) => s.spot_id === r.spot_id);
    if (!spot) {
      spot = { spot_id: r.spot_id, name: r.spot, description: r.description, items: [] };
      spots.push(spot);
    }
    if (r.wish) spot.items.push({ wish: r.wish, how_to: r.how_to });
  });

  // 후기: 최신 순 (같은 시각이면 번호가 큰 것 먼저)
  const [reviews] = await db.query(
    `SELECT nickname, content, rating, created_at
     FROM reviews WHERE temple_id = ? ORDER BY created_at DESC, review_id DESC`,
    [temple.temple_id]
  );
  // kakaoKey: 카카오 지도 키는 .env에서 읽어서 화면으로 전달 (코드에 직접 안 적음)
  res.render('temple', { temple, spots, reviews, kakaoKey: process.env.KAKAO_JS_KEY, error: req.query.error, title: `${temple.name} | 저 절로` });
});

// [181~198줄] 4. 후기 작성 (POST /temple/:id/review): 입력 검사 -> INSERT -> 상세 페이지로 이동  [Create]
// 4. 후기 작성 (폼에서 POST로 들어옴)
app.post('/temple/:id/review', async (req, res) => {
  const { nickname, content } = req.body;
  const rating = Number(req.body.rating);
  const id = req.params.id;

  // 서버에서도 입력값 검사 (브라우저의 required는 우회할 수 있어서): 빈 값이거나 별점이 1~5가 아니면 되돌려보냄
  if (!nickname || !nickname.trim() || !content || !content.trim() || !(rating >= 1 && rating <= 5)) {
    return res.redirect(`/temple/${id}?error=1#review-form`);
  }
  await db.query(
    'INSERT INTO reviews (temple_id, nickname, content, rating) VALUES (?, ?, ?, ?)',
    [id, nickname.trim().slice(0, 30), content.trim(), rating]   // 닉네임은 DB 길이(30)에 맞춰 자름
  );
  // 저장 후 redirect: 새로고침해도 후기가 중복 저장되지 않게 (POST 후 GET으로 이동)
  res.redirect(`/temple/${id}#reviews`);
});

// [200~204줄] 5. 이름 이야기 (GET /about): DB 없이 화면만 보여줌
// 5. 이름 이야기
app.get('/about', (req, res) => {
  res.render('about', { title: '저 절로 이름 이야기 | 저 절로' });
});

// ------------------------------------------------------------
// 6. 관리자 기능: 로그인 없이 "관리자 키"(.env의 ADMIN_KEY)로만 접근
//    주소: /admin?key=관리자키   (키가 틀리거나 .env에 ADMIN_KEY가 없으면 열리지 않음)
//    후기 삭제(Delete) / 절 정보 수정(Update) / 절 삭제(Delete)
// ------------------------------------------------------------
// [211~214줄] 관리자 확인 함수: 받은 키가 .env의 ADMIN_KEY와 같을 때만 true
function isAdmin(key) {
  return Boolean(process.env.ADMIN_KEY) && key === process.env.ADMIN_KEY;
}

// [216~231줄] 관리 화면 (GET /admin): 키가 맞으면 절 목록(수정/삭제 폼)과 전체 후기 목록(삭제 버튼)을 보여줌
app.get('/admin', async (req, res) => {
  const key = req.query.key;
  if (!isAdmin(key)) return res.status(403).send('관리자 키가 필요해요.');
  const [temples] = await db.query(
    'SELECT temple_id, name, address, description, image_url FROM temples ORDER BY temple_id'
  );
  // 후기가 어느 절 것인지 보이도록 temples와 JOIN
  const [reviews] = await db.query(
    `SELECT rv.review_id, rv.nickname, rv.content, rv.rating, rv.created_at, t.name AS temple
     FROM reviews rv
     JOIN temples t ON rv.temple_id = t.temple_id
     ORDER BY rv.created_at DESC, rv.review_id DESC`
  );
  res.render('admin', { temples, reviews, key, saved: req.query.saved, title: '관리 | 저 절로' });
});

// [233~251줄] 절 정보 수정 (POST /admin/temple/:id/update): 이름, 주소, 소개, 사진 경로를 UPDATE  [Update]
app.post('/admin/temple/:id/update', async (req, res) => {
  const { key, name, address, description, image_url } = req.body;
  if (!isAdmin(key)) return res.status(403).send('관리자 키가 필요해요.');
  const back = `/admin?key=${encodeURIComponent(key)}`;          // 처리 후 돌아갈 관리 화면 주소
  if (!name || !name.trim()) return res.redirect(`${back}&saved=0#t${req.params.id}`); // 이름은 비울 수 없음
  const image = (image_url || '').trim();
  await db.query(
    'UPDATE temples SET name = ?, address = ?, description = ?, image_url = ? WHERE temple_id = ?',
    [
      name.trim().slice(0, 50),                                  // DB 길이(50)에 맞춰 자름
      (address || '').trim().slice(0, 200),
      (description || '').trim(),
      image ? image.slice(0, 200) : null,                        // 사진 경로를 비우면 NULL (사진 없음)
      req.params.id,
    ]
  );
  res.redirect(`${back}&saved=1#t${req.params.id}`);
});

// [253~260줄] 절 삭제 (POST /admin/temple/:id/delete): temples에서 DELETE  [Delete]
// ON DELETE CASCADE 덕분에 그 절의 기도 장소(spots), 장소별 소원(spot_wishes), 대표 소원(temple_wishes), 후기(reviews)도 같이 지워짐
app.post('/admin/temple/:id/delete', async (req, res) => {
  const { key } = req.body;
  if (!isAdmin(key)) return res.status(403).send('관리자 키가 필요해요.');
  await db.query('DELETE FROM temples WHERE temple_id = ?', [req.params.id]);
  res.redirect(`/admin?key=${encodeURIComponent(key)}`);
});

// [262~268줄] 후기 삭제 (POST /admin/review/:id/delete): reviews에서 DELETE  [Delete]  (후기 수정은 없음)
app.post('/admin/review/:id/delete', async (req, res) => {
  const { key } = req.body;
  if (!isAdmin(key)) return res.status(403).send('관리자 키가 필요해요.');
  await db.query('DELETE FROM reviews WHERE review_id = ?', [req.params.id]);
  res.redirect(`/admin?key=${encodeURIComponent(key)}#reviews`);
});

// [270~273줄] 서버 실행: .env의 PORT(3000)로 켜고 주소를 터미널에 출력
app.listen(process.env.PORT, () => {
  console.log(`http://localhost:${process.env.PORT}`);
});
