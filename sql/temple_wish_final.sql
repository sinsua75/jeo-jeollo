-- =========================================
-- 소원별 절 추천 사이트 DB (MySQL)
-- =========================================

CREATE DATABASE IF NOT EXISTS temple_wish DEFAULT CHARACTER SET utf8mb4;
USE temple_wish;

-- 1. 지역
CREATE TABLE regions (
  region_id INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(20) NOT NULL UNIQUE          -- 서울, 부산 ...
);

-- 2. 절 (지역 이름 대신 region_id로 참조 → 3NF)
CREATE TABLE temples (
  temple_id   INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(50)  NOT NULL,
  region_id   INT          NOT NULL,
  address     VARCHAR(200),
  description TEXT,
  image_url   VARCHAR(200),                    -- 절 대표 사진 주소 (없으면 NULL)
  FOREIGN KEY (region_id) REFERENCES regions(region_id)
);

-- 3. 소원 종류
CREATE TABLE wishes (
  wish_id INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(20) NOT NULL UNIQUE,        -- 재물운, 합격운 ...
  description VARCHAR(100)                        -- 소원 카드에 보이는 한 줄 설명
);

-- 4. 절의 대표 소원 (절 N : M 소원)
CREATE TABLE temple_wishes (
  temple_id INT,
  wish_id   INT,
  PRIMARY KEY (temple_id, wish_id),
  FOREIGN KEY (temple_id) REFERENCES temples(temple_id) ON DELETE CASCADE,
  FOREIGN KEY (wish_id)   REFERENCES wishes(wish_id)   ON DELETE CASCADE
);

-- 5. 절 안의 장소 (절 1 : N 장소)
CREATE TABLE spots (
  spot_id     INT AUTO_INCREMENT PRIMARY KEY,
  temple_id   INT         NOT NULL,
  name        VARCHAR(50) NOT NULL,              -- 대웅전, 석탑 ...
  description TEXT,
  FOREIGN KEY (temple_id) REFERENCES temples(temple_id) ON DELETE CASCADE
);

-- 6. 장소별 소원 + 방법 (장소 N : M 소원)
--    how_to는 "이 장소 + 이 소원" 조합에 종속 → 중간 테이블에 둠
CREATE TABLE spot_wishes (
  spot_id INT,
  wish_id INT,
  how_to  VARCHAR(200),
  PRIMARY KEY (spot_id, wish_id),
  FOREIGN KEY (spot_id) REFERENCES spots(spot_id)   ON DELETE CASCADE,
  FOREIGN KEY (wish_id) REFERENCES wishes(wish_id)  ON DELETE CASCADE
);

-- 7. 회원 (회원가입 / 로그인)
--    비밀번호 원문은 저장하지 않고 bcrypt 해시만 저장 (유출돼도 원래 비밀번호를 알 수 없게)
--    키(user_id)가 username, password_hash를 결정 -> 키가 아닌 칸끼리 종속 없음 (3NF)
CREATE TABLE users (
  user_id       INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(20)  NOT NULL UNIQUE,      -- 로그인 아이디 (중복 불가)
  password_hash VARCHAR(100) NOT NULL              -- bcrypt 해시 (60글자)
);

-- 8. 후기 (절 1 : N 후기, 회원 1 : N 후기)
--    작성자는 이름을 적지 않고 user_id로 참조 -> 회원 이름이 바뀌어도 한 곳만 고치면 됨 (3NF)
CREATE TABLE reviews (
  review_id  INT AUTO_INCREMENT PRIMARY KEY,
  temple_id  INT         NOT NULL,
  user_id    INT         NOT NULL,                 -- 작성자 (users 참조)
  content    TEXT        NOT NULL,
  rating     TINYINT     NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at DATETIME    DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (temple_id) REFERENCES temples(temple_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)   REFERENCES users(user_id)     ON DELETE CASCADE
);

-- 샘플 데이터


-- 회원 (비밀번호는 모두 1234 를 bcrypt 로 해시한 값)
INSERT INTO users (username, password_hash) VALUES
('수아',    '$2b$10$uwYt.hCKGB9dV5TxHwfvhuelZ5LHhlUnylPf1/HPoo4mc.XZEjLgO'),
('연꽃구경','$2b$10$uwYt.hCKGB9dV5TxHwfvhuelZ5LHhlUnylPf1/HPoo4mc.XZEjLgO');

INSERT INTO regions (name) VALUES
('서울'),('인천'),('경기'),('강원'),('대구'),('경북'),('부산'),('경남'),('전남');

INSERT INTO wishes (name) VALUES
('재물운'),('합격운'),('취업운'),('건강운'),('연애운'),('자손운'),('한 가지 소원');

INSERT INTO temples (name, region_id, address) VALUES
('봉은사',        1, '서울 강남구 삼성동'),
('보문사',        2, '인천 강화군 석모도'),
('칠장사',        3, '경기 안성시'),
('낙산사 홍련암', 4, '강원 양양군'),
('팔공산 갓바위', 5, '대구 팔공산'),
('운문사 사리암', 6, '경북 청도군'),
('해동용궁사',    7, '부산 기장군 기장읍 용궁길 86'),
('보리암',        8, '경남 남해군 상주면 보리암로 665'),
('해인사',        8, '경남 합천군'),
('향일암',        9, '전남 여수시');

-- 절의 대표 소원
INSERT INTO temple_wishes (temple_id, wish_id) VALUES
(1,1),          -- 봉은사: 재물운
(5,2),(5,7),    -- 갓바위: 합격운, 한 가지 소원
(6,7),          -- 사리암: 한 가지 소원
(7,6),(7,7),    -- 해동용궁사: 자손운, 한 가지 소원
(8,7),          -- 보리암: 한 가지 소원
(3,2),(9,2),(10,2); -- 칠장사·해인사·향일암: 합격운

-- 해동용궁사 장소 예시 (나머지 절도 같은 방식으로 추가)
INSERT INTO spots (temple_id, name, description) VALUES
(7, '굴법당(미륵전)', '대웅전 옆, 득남불로 알려진 미륵좌상'),
(7, '동전 던지기 터', '다리를 건너면 나오는 동전 던지기 장소'),
(7, '소원초',        '초에 불을 붙이고 소원지를 넣는 곳');

INSERT INTO spot_wishes (spot_id, wish_id, how_to) VALUES
(1, 6, '득남불 앞에서 기도하기'),
(2, 7, '동전을 던져 넣으며 소원 빌기'),
(3, 7, '초에 불을 붙이고 소원지 넣기');


-- 나머지 절 기도 장소 (spot_id는 이름으로 찾아서 연결)
INSERT INTO spots (temple_id, name, description) VALUES
(1,  '미륵대불',          '봉은사 경내에 우뚝 서 있는 큰 석불'),
(1,  '판전',              '추사 김정희의 마지막 글씨 현판이 걸린 건물'),
(2,  '마애관음보살좌상',  '낙가산 바위에 새겨진 관음보살, 눈썹바위 아래'),
(3,  '나한전',            '과거 급제를 빌던 이야기가 전해지는 법당'),
(4,  '홍련암 법당',       '바닥 틈으로 파도 치는 바다가 내려다보이는 법당'),
(4,  '해수관음상',        '낙산사 바다를 바라보고 서 있는 큰 관음상'),
(5,  '관봉 석조여래좌상', '팔공산 정상에서 갓을 쓴 모습의 부처님'),
(6,  '나반존자 기도처',   '사리암에서 기도가 영험하다고 알려진 곳'),
(8,  '해수관음보살상',    '남해 바다를 내려다보는 관음상'),
(8,  '삼층석탑',          '보리암 앞 바다 전망의 석탑'),
(9,  '대적광전',          '해인사의 중심 법당'),
(9,  '장경판전',          '팔만대장경을 보관한 건물'),
(10, '원통보전',          '향일암의 중심 법당, 관음보살을 모신 곳'),
(10, '일출 전망대',       '바다 위로 해가 뜨는 모습을 보는 곳');

INSERT INTO spot_wishes (spot_id, wish_id, how_to) VALUES
((SELECT spot_id FROM spots WHERE temple_id=1  AND name='미륵대불'),          1, '대불 앞에서 합장하고 재물운 기도하기'),
((SELECT spot_id FROM spots WHERE temple_id=1  AND name='판전'),              2, '현판을 바라보며 공부와 합격 기원하기'),
((SELECT spot_id FROM spots WHERE temple_id=2  AND name='마애관음보살좌상'),  7, '관음보살 앞에서 한 가지 소원 정성껏 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=3  AND name='나한전'),            2, '나한님 앞에서 합격 기원 절 올리기'),
((SELECT spot_id FROM spots WHERE temple_id=4  AND name='홍련암 법당'),       7, '파도 소리를 들으며 소원 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=4  AND name='해수관음상'),        4, '관음상 앞에서 가족의 건강 기도하기'),
((SELECT spot_id FROM spots WHERE temple_id=5  AND name='관봉 석조여래좌상'), 2, '부처님 앞에서 합격 소원 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=5  AND name='관봉 석조여래좌상'), 7, '한 가지 소원만 정해서 정성껏 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=6  AND name='나반존자 기도처'),   7, '기도처에서 한 가지 소원 간절히 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=8  AND name='해수관음보살상'),    7, '바다를 바라보며 한 가지 소원 빌기'),
((SELECT spot_id FROM spots WHERE temple_id=8  AND name='삼층석탑'),          7, '석탑 앞에서 소원 마음속으로 말하기'),
((SELECT spot_id FROM spots WHERE temple_id=9  AND name='대적광전'),          2, '법당에서 합장하고 합격 기도하기'),
((SELECT spot_id FROM spots WHERE temple_id=9  AND name='장경판전'),          2, '대장경 앞에서 공부 마음가짐 다지기'),
((SELECT spot_id FROM spots WHERE temple_id=10 AND name='원통보전'),          2, '관음보살 앞에서 합격 기도하기'),
((SELECT spot_id FROM spots WHERE temple_id=10 AND name='일출 전망대'),       7, '해가 뜰 때 한 가지 소원 빌기');

INSERT INTO reviews (temple_id, user_id, content, rating) VALUES
(7, (SELECT user_id FROM users WHERE username = '수아'), '바다 바로 앞이라 너무 예뻤어요', 5);

-- =========================================
-- 소개 문구 / 사진 주소
-- =========================================
-- 소원마다 한 줄 설명
UPDATE wishes SET description = '돈이 돌아오는 자리'     WHERE name = '재물운';
UPDATE wishes SET description = '시험과 관문 앞에서'     WHERE name = '합격운';
UPDATE wishes SET description = '새로운 일을 시작하며'   WHERE name = '취업운';
UPDATE wishes SET description = '몸과 마음의 회복'       WHERE name = '건강운';
UPDATE wishes SET description = '인연을 만나고 싶다면'   WHERE name = '연애운';
UPDATE wishes SET description = '아이를 기다리는 마음'   WHERE name = '자손운';
UPDATE wishes SET description = '그 외의 간절한 바람'    WHERE name = '한 가지 소원';

-- 절 한 줄 소개 (temples.description 컬럼 사용)
UPDATE temples SET description = '도심 한가운데서 재물운 기도로 이름난 절.'                     WHERE name = '봉은사';
UPDATE temples SET description = '강화 석모도에 있는, 전국 3대 기도처로 꼽히는 관음 도량.'       WHERE name = '보문사';
UPDATE temples SET description = '수능 기도 명당으로 자주 언급되는 안성의 절.'                   WHERE name = '칠장사';
UPDATE temples SET description = '절벽 아래 바다와 맞닿은 법당, 파도가 기도 소리를 대신하는 곳.' WHERE name = '낙산사 홍련암';
UPDATE temples SET description = '돌로 깎은 부처님 앞에서, 한 가지 소원만 비는 곳.'             WHERE name = '팔공산 갓바위';
UPDATE temples SET description = '3번 올라가 기도하면 소원이 이뤄진다고 전해지는 암자.'         WHERE name = '운문사 사리암';
UPDATE temples SET description = '바다 위로 이어지는 계단 끝, 파도 소리와 함께 소원을 비는 곳.' WHERE name = '해동용궁사';
UPDATE temples SET description = '남해 금산에 자리한 3대 기도처, 한 가지 소원 이야기가 전해져요.' WHERE name = '보리암';
UPDATE temples SET description = '합천 가야산의 큰 절, 수능 기도 명당으로 자주 언급돼요.'        WHERE name = '해인사';
UPDATE temples SET description = '여수 바다를 내려다보는 암자, 수능 기도 명당으로 알려져 있어요.' WHERE name = '향일암';

-- 절 사진 (public/images 폴더의 파일)
UPDATE temples SET image_url = '/images/temple-haedong.jpg' WHERE name = '해동용궁사';
UPDATE temples SET image_url = '/images/temple-sariam.jpg'  WHERE name = '운문사 사리암';
UPDATE temples SET image_url = '/images/temple-gatbawi.jpg' WHERE name = '팔공산 갓바위';

-- =========================================
-- 주요 쿼리
-- =========================================

-- [1] 소원 선택 → 그 소원으로 유명한 절 (+지역)
SELECT t.temple_id, t.name AS temple, r.name AS region
FROM temple_wishes tw
JOIN temples t ON tw.temple_id = t.temple_id
JOIN regions r ON t.region_id  = r.region_id
JOIN wishes  w ON tw.wish_id   = w.wish_id
WHERE w.name = '합격운';

-- [2] 절 상세 → 장소별로 무슨 소원을 어떻게 비는지
SELECT s.name AS spot, w.name AS wish, sw.how_to
FROM spots s
JOIN spot_wishes sw ON s.spot_id  = sw.spot_id
JOIN wishes w       ON sw.wish_id = w.wish_id
WHERE s.temple_id = 7;

-- [3] 절별 평균 평점 + 후기 수
SELECT t.name, ROUND(AVG(rv.rating),1) AS avg_rating, COUNT(rv.review_id) AS cnt
FROM temples t
LEFT JOIN reviews rv ON t.temple_id = rv.temple_id
GROUP BY t.temple_id, t.name;

-- [4] 지역 필터: 선택한 지역(region_id = 7)의 절만 보기 (메인 화면 지역 칩)
SELECT t.temple_id, t.name, r.name AS region,
       ROUND(AVG(rv.rating),1) AS avg_rating, COUNT(rv.review_id) AS review_count
FROM temples t
JOIN regions r       ON t.region_id = r.region_id
LEFT JOIN reviews rv ON t.temple_id = rv.temple_id
WHERE t.region_id = 7
GROUP BY t.temple_id, t.name, r.name;

-- [5] 후기 등록 (후기 작성 폼)
INSERT INTO reviews (temple_id, user_id, content, rating)
VALUES (7, (SELECT user_id FROM users WHERE username = '연꽃구경'), '계단이 길지만 풍경이 좋아요', 4);

-- [5-2] 절 상세 후기 목록 (작성자 아이디는 users 와 JOIN 해서 가져옴)
SELECT u.username AS nickname, rv.content, rv.rating, rv.created_at
FROM reviews rv
JOIN users u ON rv.user_id = u.user_id
WHERE rv.temple_id = 7
ORDER BY rv.created_at DESC;

-- [6] 지금 가장 많은 절과 연결된 소원 (메인 TODAY 카드)
SELECT w.name
FROM wishes w
JOIN temple_wishes tw ON w.wish_id = tw.wish_id
GROUP BY w.wish_id, w.name
ORDER BY COUNT(*) DESC
LIMIT 1;
