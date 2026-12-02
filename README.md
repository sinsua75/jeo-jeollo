# 저 절로 — 소원별 절 추천 서비스

> 내 소원, 어느 절로 가야 이뤄질까?

소원을 하나 고르면, 그 마음과 닿아 있는 전국의 절을 지역별로 보여주고, 절 안에서 어디서 어떻게 빌면 좋은지(전해지는 이야기)를 안내하는 웹 서비스입니다. 데이터베이스 수업 개별 프로젝트입니다.

## 사용 기술
- DB: MySQL 8 (3NF)
- 서버: Node.js, Express 5, mysql2(connection pool), dotenv, express-session, bcryptjs
- 화면: EJS (서버에서 HTML을 만들어 보냄)
- 지도: 카카오맵 JavaScript API (선택, 키가 없으면 주소만 표시)

## 폴더 구조
```
app.js                 서버 (라우팅 + SQL 쿼리)
db.js                  MySQL 연결 (connection pool)
sql/temple_wish_final.sql   DB 생성 + 샘플 데이터 + 주요 쿼리 (이 파일 하나만 실행)
views/                 화면(EJS)
public/                CSS, 이미지
docs/                  ER 다이어그램, 정규화 설명
.env.example           환경 변수 예시 (복사해서 .env로 사용)
```

## 실행 방법
1. MySQL에서 `sql/temple_wish_final.sql` 전체를 실행합니다. (`temple_wish` 데이터베이스가 만들어집니다)
2. `.env.example`을 복사해서 `.env` 파일을 만들고 `DB_PASSWORD`에 본인 MySQL 비밀번호를 넣습니다. (관리 화면을 쓰려면 `ADMIN_USERNAME`에 관리자 아이디를 적고, 그 아이디로 회원가입합니다)
3. 터미널에서 실행합니다.
   ```
   npm install
   npm start
   ```
4. 브라우저에서 http://localhost:3000 을 엽니다.

## 데이터베이스
테이블 8개: `regions`, `temples`, `wishes`, `temple_wishes`, `spots`, `spot_wishes`, `reviews`, `users`

- ER 다이어그램: [docs/er_diagram.png](docs/er_diagram.png)
- 정규화(1NF~3NF) 설명: [docs/normalization.md](docs/normalization.md)

## 주의
- 절 안의 이야기는 예로부터 전해지는 이야기를 바탕으로 정리한 것으로, 공식 정보가 아닙니다.
- `.env`(비밀번호, API 키)는 저장소에 올리지 않습니다.
