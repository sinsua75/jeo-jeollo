// [1~14줄] DB 연결 풀 만들기: mysql2 가져오기 -> .env 읽기 -> 접속 정보로 풀 생성 -> app.js에서 쓰도록 내보내기
const mysql = require('mysql2/promise');   // Promise 버전: await로 쿼리 결과를 기다릴 수 있음
require('dotenv').config();

// 연결 풀: 요청마다 새로 연결하지 않고 미리 만들어 둔 연결을 돌려 쓴다
// 접속 정보는 .env에서 읽는다 (비밀번호를 코드/GitHub에 올리지 않기 위해)
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

module.exports = pool;   // app.js에서 require('./db')로 가져다 씀
