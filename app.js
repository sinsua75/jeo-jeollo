// ============================================================
// 저 절로 - 소원별 절 추천 서비스 (Node.js + Express + EJS + MySQL)
// 흐름: 브라우저 요청 -> 라우트(app.get/post) -> SQL로 DB 조회 -> EJS 화면에 값 전달 -> HTML 응답
//
// [이 파일 한눈에 보기]
//  20~31줄    기본 설정 (라이브러리, EJS, 폼 읽기)
//  33~45줄    로그인 설정 (세션, 모든 화면에 user 넘기기)
//  47~52줄    별점 함수 stars()
//  54~71줄    절에 소원 태그 붙이는 함수 attachWishTags()
//  73~89줄    절 카드 공통 SQL (평균 평점, 후기 수)
//  91~118줄   1. 메인 페이지  GET /
//  120~154줄  2. 소원 결과    GET /wish/:id
//  156~200줄  3. 절 상세      GET /temple/:id
//  202~222줄  4. 후기 작성    POST /temple/:id/review  (로그인 필요, Create)
//  224~228줄  5. 이름 이야기  GET /about
//  230~293줄  6. 회원가입 · 로그인 · 로그아웃  /signup /login /logout  (users, 세션, 해시)
//  295~358줄  7. 관리자 기능  /admin (관리자 계정만: 후기 삭제, 절 수정, 절 삭제)  (Update, Delete)
//  360~363줄  서버 실행
// ============================================================
// [20~31줄] 기본 설정: .env 읽기 -> express, db 가져오기 -> 서버(app) 만들기 -> 화면/정적파일/폼 설정
require('dotenv').config();               // .env 파일의 값(DB 비밀번호, 카카오 키, 관리자 아이디)을 process.env로 읽어옴
const express = require('express');
const db = require('./db');               // db.js에서 만든 MySQL 연결 풀
const session = require('express-session'); // 로그인 상태(세션)를 서버가 기억하게 해주는 라이브러리
const bcrypt = require('bcryptjs');          // 비밀번호를 해시(되돌릴 수 없는 글자)로 바꾸고 비교해주는 라이브러리

const app = express();
app.set('view engine', 'ejs');            // 화면 템플릿으로 EJS 사용
app.set('views', './views');              // 화면 파일 위치
app.use(express.static('public'));        // css, 이미지 폴더
app.use(express.urlencoded({ extended: false })); // 후기 폼(POST) 값을 읽기 위한 설정 -> req.body로 접근

// [33~45줄] 로그인 설정: 세션(출입증) 만들기 + 모든 화면에서 user(로그인한 사람)를 쓸 수 있게 넘기기
// 로그인하면 서버가 세션(출입증)을 만들고, 브라우저 쿠키에는 그 번호표만 줌 (비밀번호는 쿠키에 안 들어감)
app.use(session({
  secret: process.env.SESSION_SECRET || 'jeo-jeollo-dev-secret', // 쿠키 위조를 막는 비밀 문자열 (.env의 SESSION_SECRET)
  resave: false,              // 바뀐 게 없으면 다시 저장하지 않음
  saveUninitialized: false,   // 로그인 전에는 세션을 만들지 않음
  cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 2 },  // 자바스크립트에서 쿠키를 못 읽게, 2시간 동안 로그인 유지
}));
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;   // 모든 EJS 화면에서 user로 쓸 수 있음 (로그인 안 했으면 null)
  res.locals.isAdmin = isAdmin(req);            // 관리자 계정이면 true (위쪽 메뉴에 '관리' 링크를 보여줄 때 씀)
  next();                                       // 다음 단계(라우트)로 넘김
});

// [47~52줄] 별점 함수: 평균 평점 숫자를 ★☆ 글자로 바꿔줌
// 화면(ejs)에서 별점을 ★☆로 그려주는 함수 (app.locals에 넣으면 모든 ejs에서 stars()로 쓸 수 있음)
app.locals.stars = (n) => {
  const full = Math.round(n || 0);        // 평균 평점을 반올림해서 채울 별 개수로 사용 (null이면 0)
  return '★'.repeat(full) + '☆'.repeat(5 - full);
};

// [54~71줄] 절 목록에 대표 소원 태그(재물운, 합격운 ...)를 붙이는 함수
// 절 목록에 "대표 소원 태그"를 붙여주는 함수 (temple_wishes + wishes 조회)
// 절마다 쿼리를 날리면 느려지니까(N+1 문제), 절 id를 모아서 한 번에 조회한다
async function attachWishTags(temples) {
  if (temples.length === 0) return temples;
  const ids = temples.map((t) => t.temple_id);
  const [rows] = await db.query(
    `SELECT tw.temple_id, w.wish_id, w.name
     FROM temple_wishes tw
     JOIN wishes w ON tw.wish_id = w.wish_id   -- [JOIN] 소원 이름 가져오기 (화면: 절 카드의 소원 태그)
     WHERE tw.temple_id IN (?)`,          // ? 자리에 배열이 들어가면 (1,2,3)으로 펼쳐짐
    [ids]
  );
  temples.forEach((t) => {
    t.wishes = rows.filter((r) => r.temple_id === t.temple_id); // 각 절에 자기 소원만 골라 붙임
  });
  return temples;
}

// [73~89줄] 공통 SQL: 절 + 지역 + 평균 평점 + 후기 수 (메인, 소원 결과, 절 상세가 같이 씀)
// - JOIN regions: 절의 지역 이름을 가져오기 위해 (3NF로 분리한 테이블)
// - LEFT JOIN reviews: 후기가 없는 절도 목록에 나와야 하니까 (JOIN이면 빠짐)
// - 평균 평점은 저장하지 않고 AVG()로 계산 (후기가 늘 때마다 값이 어긋나지 않게)
const TEMPLE_CARD_SQL = `
  SELECT t.temple_id, t.name, t.description, t.image_url, t.address,
         r.name AS region,
         ROUND(AVG(rv.rating), 1) AS avg_rating,
         COUNT(rv.review_id)      AS review_count
  FROM temples t
  JOIN regions r        ON t.region_id  = r.region_id   -- [JOIN] 지역 이름 (화면: 카드의 지역 표시 / 메인, 소원 결과, 절 상세 공통)
  LEFT JOIN reviews rv  ON t.temple_id  = rv.temple_id   -- [LEFT JOIN] 평균 별점, 후기 수 (화면: 카드의 별점 / 후기 없는 절도 나오게)
`;
// 집계함수(AVG, COUNT)를 쓰면 나머지 컬럼은 전부 GROUP BY에 적어야 함 (MySQL ONLY_FULL_GROUP_BY)
const TEMPLE_CARD_GROUP = `
  GROUP BY t.temple_id, t.name, t.description, t.image_url, t.address, r.name
`;

// [91~118줄] 1. 메인 페이지 (GET /): 소원 목록, 지역 칩, 절 카드(기본 4곳 / 지역 필터 / 더보기), TODAY 소원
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
     JOIN temple_wishes tw ON w.wish_id = tw.wish_id   -- [JOIN] 소원별 연결된 절 개수 (화면: 메인의 TODAY 소원)
     GROUP BY w.wish_id, w.name ORDER BY COUNT(*) DESC LIMIT 1`
  );
  res.render('index', { wishes, temples, counts, topWish, regions, regionId, showAll, title: '저 절로 | 내 소원, 어느 절로 가야 이뤄질까?' });
});

// [120~154줄] 2. 소원 결과 (GET /wish/:id): 그 소원과 연결된 절 목록 + 지역 필터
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
     JOIN temples t ON tw.temple_id = t.temple_id   -- [JOIN] 소원-절 연결에서 절 찾기 (화면: 소원 결과의 지역 버튼)
     JOIN regions r ON t.region_id  = r.region_id   -- [JOIN] 절의 지역 이름 (화면: 소원 결과의 지역 버튼)
     WHERE tw.wish_id = ?
     ORDER BY r.region_id`,
    [wish.wish_id]
  );
  res.render('wish', { wish, temples, regions, regionId, title: `${wish.name} 절 찾기 | 저 절로` });
});

// [156~200줄] 3. 절 상세 (GET /temple/:id): 절 정보, 기도 장소(장소별 소원+방법), 후기 목록, 카카오 지도 키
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
     LEFT JOIN spot_wishes sw ON s.spot_id  = sw.spot_id   -- [LEFT JOIN] 장소별 소원과 기도 방법 (화면: 절 상세의 기도 장소)
     LEFT JOIN wishes w       ON sw.wish_id = w.wish_id   -- [LEFT JOIN] 소원 이름 (화면: 절 상세의 기도 장소)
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
    `SELECT u.username AS nickname, rv.content, rv.rating, rv.created_at
     FROM reviews rv
     JOIN users u ON rv.user_id = u.user_id   -- [JOIN] 후기 작성자 아이디 (화면: 절 상세의 후기 목록)
     WHERE rv.temple_id = ?
     ORDER BY rv.created_at DESC, rv.review_id DESC`,
    [temple.temple_id]
  );
  // kakaoKey: 카카오 지도 키는 .env에서 읽어서 화면으로 전달 (코드에 직접 안 적음)
  res.render('temple', { temple, spots, reviews, kakaoKey: process.env.KAKAO_JS_KEY, error: req.query.error, title: `${temple.name} | 저 절로` });
});

// [202~222줄] 4. 후기 작성 (POST /temple/:id/review): 로그인 확인 -> 입력 검사 -> INSERT -> 상세 페이지로 이동  [Create]
// 4. 후기 작성 (폼에서 POST로 들어옴)
app.post('/temple/:id/review', async (req, res) => {
  // 로그인한 사람만 후기를 쓸 수 있음: 로그인 안 했으면 로그인 화면으로 보내고, 로그인 후 이 절로 돌아오게 함
  if (!req.session.user) return res.redirect(`/login?next=${encodeURIComponent('/temple/' + req.params.id)}`);
  const { content } = req.body;
  const userId = req.session.user.user_id;   // 작성자는 입력받지 않고 로그인한 회원 번호를 그대로 사용 (users 참조)
  const rating = Number(req.body.rating);
  const id = req.params.id;

  // 서버에서도 입력값 검사 (브라우저의 required는 우회할 수 있어서): 빈 값이거나 별점이 1~5가 아니면 되돌려보냄
  if (!content || !content.trim() || !(rating >= 1 && rating <= 5)) {
    return res.redirect(`/temple/${id}?error=1#review-form`);
  }
  await db.query(
    'INSERT INTO reviews (temple_id, user_id, content, rating) VALUES (?, ?, ?, ?)',
    [id, userId, content.trim(), rating]
  );
  // 저장 후 redirect: 새로고침해도 후기가 중복 저장되지 않게 (POST 후 GET으로 이동)
  res.redirect(`/temple/${id}#reviews`);
});

// [224~228줄] 5. 이름 이야기 (GET /about): DB 없이 화면만 보여줌
// 5. 이름 이야기
app.get('/about', (req, res) => {
  res.render('about', { title: '저 절로 이름 이야기 | 저 절로' });
});

// ------------------------------------------------------------
// 6. 회원가입 · 로그인 (users 테이블, 세션)
//    - 비밀번호는 bcrypt로 해시해서 password_hash에 저장 (원래 비밀번호는 어디에도 저장하지 않음)
//    - 로그인하면 세션에 { user_id, username }을 저장 -> 후기 작성은 로그인한 사람만 가능
// ------------------------------------------------------------
// [235~238줄] 돌아갈 주소 검사 함수: 같은 사이트 안의 주소("/"로 시작)일 때만 허용 (다른 사이트로 보내는 것을 막음)
function safeNext(n) {
  return (typeof n === 'string' && /^\/(?!\/)/.test(n)) ? n : '/';
}

// [240~244줄] 회원가입 화면 (GET /signup)
app.get('/signup', (req, res) => {
  if (req.session.user) return res.redirect('/');   // 이미 로그인했으면 메인으로
  res.render('signup', { error: null, username: '', title: '회원가입 | 저 절로' });
});

// [246~267줄] 회원가입 처리 (POST /signup): 입력 검사 -> 아이디 중복 확인 -> 비밀번호 해시 -> users에 INSERT  [Create]
app.post('/signup', async (req, res) => {
  const username = (req.body.username || '').trim();
  const { password, password2 } = req.body;
  const fail = (msg) => res.status(400).render('signup', { error: msg, username, title: '회원가입 | 저 절로' });

  if (!/^[A-Za-z0-9가-힣_]{2,20}$/.test(username)) return fail('아이디는 2~20자의 한글, 영문, 숫자, _ 만 쓸 수 있어요.');
  if (!password || password.length < 4) return fail('비밀번호는 4자 이상이어야 해요.');
  if (password !== password2) return fail('비밀번호 확인이 서로 달라요.');

  const [[dup]] = await db.query('SELECT user_id FROM users WHERE username = ?', [username]);
  if (dup) return fail('이미 사용 중인 아이디예요.');

  const hash = await bcrypt.hash(password, 10);     // 비밀번호 -> 해시 (10 = 계산을 일부러 느리게 하는 정도)
  try {
    await db.query('INSERT INTO users (username, password_hash) VALUES (?, ?)', [username, hash]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail('이미 사용 중인 아이디예요.');   // 동시에 같은 아이디로 가입한 경우
    throw e;
  }
  res.redirect('/login?joined=1');                  // 가입 후 로그인 화면으로
});

// [269~274줄] 로그인 화면 (GET /login): ?next= 는 로그인 후 돌아갈 주소, ?joined=1 은 방금 가입했다는 표시
app.get('/login', (req, res) => {
  const next = safeNext(req.query.next);
  if (req.session.user) return res.redirect(next);
  res.render('login', { error: null, username: '', next, joined: req.query.joined, title: '로그인 | 저 절로' });
});

// [276~288줄] 로그인 처리 (POST /login): 아이디로 users 조회 -> 비밀번호 비교 -> 맞으면 세션 만들기
app.post('/login', async (req, res) => {
  const username = (req.body.username || '').trim();
  const next = safeNext(req.body.next);
  const [[u]] = await db.query('SELECT user_id, username, password_hash FROM users WHERE username = ?', [username]);
  // 입력한 비밀번호를 같은 방식으로 해시해서 저장된 해시와 비교 (아이디가 없든 비밀번호가 틀리든 같은 문구로 안내)
  const ok = u && await bcrypt.compare(req.body.password || '', u.password_hash);
  if (!ok) return res.status(401).render('login', { error: '아이디 또는 비밀번호가 틀렸어요.', username, next, joined: null, title: '로그인 | 저 절로' });

  await new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve()))); // 새 세션 발급 (이전 세션 재사용 방지)
  req.session.user = { user_id: u.user_id, username: u.username };   // 세션에 "로그인한 사람" 기록
  res.redirect(next);
});

// [290~293줄] 로그아웃 (POST /logout): 세션을 없애고 메인으로
app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

// ------------------------------------------------------------
// 7. 관리자 기능: 로그인한 사람 중 "관리자 아이디"(.env의 ADMIN_USERNAME)만 접근
//    주소: /admin   (로그인 전이면 로그인 화면으로, 관리자가 아니면 403, .env에 ADMIN_USERNAME이 없으면 아무도 못 염)
//    후기 삭제(Delete) / 절 정보 수정(Update) / 절 삭제(Delete)
// ------------------------------------------------------------
// [300~304줄] 관리자 확인 함수: 로그인했고, 그 아이디가 .env의 ADMIN_USERNAME과 같을 때만 true
function isAdmin(req) {
  const user = req.session && req.session.user;
  return Boolean(process.env.ADMIN_USERNAME) && Boolean(user) && user.username === process.env.ADMIN_USERNAME;
}

// [306~311줄] 관리자 확인 미들웨어: 관리자 라우트 앞에 끼워서 "로그인 -> 관리자인지" 검사 (통과하면 next()로 라우트 실행)
function requireAdmin(req, res, next) {
  if (!req.session.user) return res.redirect('/login?next=' + encodeURIComponent('/admin'));   // 로그인 전: 로그인 화면으로
  if (!isAdmin(req)) return res.status(403).send('관리자만 볼 수 있어요.');                    // 로그인했지만 관리자가 아님
  next();
}

// [313~327줄] 관리 화면 (GET /admin): 관리자만 열림. 절 목록(수정/삭제 폼)과 전체 후기 목록(삭제 버튼)을 보여줌
app.get('/admin', requireAdmin, async (req, res) => {
  const [temples] = await db.query(
    'SELECT temple_id, name, address, description, image_url FROM temples ORDER BY temple_id'
  );
  // 후기가 어느 절 것인지 보이도록 temples와 JOIN
  const [reviews] = await db.query(
    `SELECT rv.review_id, u.username AS nickname, rv.content, rv.rating, rv.created_at, t.name AS temple
     FROM reviews rv
     JOIN temples t ON rv.temple_id = t.temple_id   -- [JOIN] 후기가 어느 절 것인지 (화면: 관리 화면의 후기 목록)
     JOIN users u   ON rv.user_id   = u.user_id     -- [JOIN] 후기 작성자 아이디 (화면: 관리 화면의 후기 목록)
     ORDER BY rv.created_at DESC, rv.review_id DESC`
  );
  res.render('admin', { temples, reviews, saved: req.query.saved, title: '관리 | 저 절로' });
});

// [329~345줄] 절 정보 수정 (POST /admin/temple/:id/update): 이름, 주소, 소개, 사진 경로를 UPDATE  [Update]
app.post('/admin/temple/:id/update', requireAdmin, async (req, res) => {
  const { name, address, description, image_url } = req.body;
  if (!name || !name.trim()) return res.redirect(`/admin?saved=0#t${req.params.id}`);   // 이름은 비울 수 없음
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
  res.redirect(`/admin?saved=1#t${req.params.id}`);
});

// [347~352줄] 절 삭제 (POST /admin/temple/:id/delete): temples에서 DELETE  [Delete]
// ON DELETE CASCADE 덕분에 그 절의 기도 장소(spots), 장소별 소원(spot_wishes), 대표 소원(temple_wishes), 후기(reviews)도 같이 지워짐
app.post('/admin/temple/:id/delete', requireAdmin, async (req, res) => {
  await db.query('DELETE FROM temples WHERE temple_id = ?', [req.params.id]);
  res.redirect('/admin');
});

// [354~358줄] 후기 삭제 (POST /admin/review/:id/delete): reviews에서 DELETE  [Delete]  (후기 수정은 없음)
app.post('/admin/review/:id/delete', requireAdmin, async (req, res) => {
  await db.query('DELETE FROM reviews WHERE review_id = ?', [req.params.id]);
  res.redirect('/admin#reviews');
});

// [360~363줄] 서버 실행: .env의 PORT(3000)로 켜고 주소를 터미널에 출력
app.listen(process.env.PORT, () => {
  console.log(`http://localhost:${process.env.PORT}`);
});
