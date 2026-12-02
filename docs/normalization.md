# 정규화 설명 (3NF)

## 테이블 관계
| 관계 | 종류 | 구현 |
|---|---|---|
| regions — temples | 1 : N | `temples.region_id` (FK) |
| temples — wishes | N : M | 연결 테이블 `temple_wishes` (복합 PK) |
| temples — spots | 1 : N | `spots.temple_id` (FK) |
| spots — wishes | N : M | 연결 테이블 `spot_wishes` (복합 PK) + `how_to` |
| temples — reviews | 1 : N | `reviews.temple_id` (FK) |
| users | 독립 테이블 | 회원가입·로그인 (`username`은 UNIQUE). 후기 작성자 이름(`reviews.nickname`)은 작성 시점의 아이디를 기록 |

## 제1정규형 (1NF) — 한 칸에는 값 하나
절의 대표 소원을 `temples` 한 칸에 "재물운, 합격운"처럼 적으면 값이 여러 개 들어갑니다.
그래서 `temple_wishes`(절 ↔ 소원) 테이블로 나눠, 한 행에 값 하나만 들어가게 했습니다.

## 제2정규형 (2NF) — 복합 PK 전체에 종속
`spot_wishes`의 기본키는 (`spot_id`, `wish_id`)입니다.
`how_to`(어떻게 비는지)는 "어느 장소인지"만으로도, "어느 소원인지"만으로도 정해지지 않고
**둘의 조합**으로만 정해집니다. 즉 PK 일부가 아니라 전체에 종속되므로 2NF를 만족합니다.

## 제3정규형 (3NF) — 이행 종속 제거
`temples`에 지역 이름을 직접 적으면 `temple_id → 지역 → 지역 이름`처럼 일반 칼럼을 거친 종속이 생깁니다.
지역을 `regions`로 분리하고 `temples`에는 `region_id`만 두어 이행 종속을 없앴습니다.

## 설계 판단
- **평균 별점은 저장하지 않습니다.** 후기가 추가될 때마다 같이 고쳐야 해서 값이 어긋날 수 있으므로, 조회할 때 `AVG(rating)`로 계산합니다.
- **`temple_wishes`와 `spot_wishes`가 둘 다 있는 이유:** 절의 대표 소원은 사람이 정한 값이라 장소 데이터에서 계산할 수 없습니다.
- **`ON DELETE CASCADE`:** 절을 지우면 그 절의 장소, 후기, 연결 정보가 함께 지워져 고아 데이터가 남지 않습니다.
- **`temples.address`:** 화면에 보여주는 주소 문자열입니다. 지역 분류는 `region_id`가 담당합니다.
- **`users` (회원):** `user_id`가 `username`, `password_hash`를 결정하고 키가 아닌 칸끼리 종속이 없어 3NF입니다. 비밀번호 원문은 저장하지 않고 bcrypt 해시만 저장합니다.
- **`reviews.nickname`:** 작성 시점의 로그인 아이디를 그대로 기록합니다. 회원 정보가 바뀌거나 탈퇴해도 이미 쓴 후기의 작성자 표시가 유지됩니다.
