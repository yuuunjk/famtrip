/* 우리 가족 여행 기록 — 오프라인에서도 열리는 PWA 서비스 워커 (v1.4.0 · famtrip)
   · 글꼴(부산단디고딕 woff2) · 아이콘 · 지도 SVG · 엽서/캡쳐 · 모든 CSS/JS 를 한 번에 캐시한다
   · 페이지는 네트워크 우선(오프라인이면 캐시), 정적 파일은 캐시 우선
   · activate 는 famtrip- 접두사의 옛 캐시만 지운다 (다른 앱 캐시 보호)
   · 앱 밖(드라이브·Gemini)으로 가는 요청은 건드리지 않는다 (오프라인 동기화는 sync.js 에서 건너뜀)
   · v1.2.0: 부산단디고딕 글꼴 · 부부 가계부 시트 양방향 연동(sheet.js) · 날짜별 합계 · 아이 모드 내 용돈 · 종이 여행일지 사진
   · v1.3.0: 기간별 숙소 · 계속 추가 모달 · 날 바꾸기 · 경비 날짜별 모아보기 · 아이 모드 꽉 찬 하루/여행 목록
     · 추억 지도(대한민국 중심 세계지도 · 시도/251개 시군구 · 핀치 줌) · ✨ 추천 일정(Gemini)
   · v1.3.0-r1: 🗺️ 일정 지도(③ 미니멀 OpenStreetMap · Leaflet 로컬 벤더 vendor/leaflet.*) · 📌 미정(날짜 미정 가고 싶은 곳)
     · OpenStreetMap 타일·Nominatim 검색은 앱 밖 주소라 캐시하지 않고 서비스 워커가 건드리지 않는다
   · v1.3.0-r2: 최종 가족 여행 아이콘 교체(엄마 눈매 수정본 · LANCZOS 리사이즈) · 아이콘 경로 캐시 버스팅 ?v=130r2
   · v1.3.0-r3: 최종 확정 하트 꼬리 날개 가족 비행기 아이콘 교체(LANCZOS 리사이즈) · 아이콘 경로 캐시 버스팅 ?v=130r3
   · v1.4.0: 💌 하트 아이콘 맞춤 부티크 디자인 전면 리뉴얼 — 웜 크림 바탕 #FAF8F4 · 딥 틸 #1D4D54 · 소프트 코랄 #D96B52
     · 헤더 하트 아이콘 통합 · 딥 틸 히어로(D-day 코랄 블록 · 점선 비행 궤도) · 4탭 언더라인 · 코랄 날짜 칩
     · 타임라인 점선 레일 · 여행일지 카드 · 태블릿 우측 요약 카드 3장(여정·경비·짐/쇼핑) · 전 화면·모달·지도·아이 모드 톤 통일
   · v1.4.0-r1: 태블릿 가로(2열) 정렬 — 히어로 배너(D-Day 영역)와 우측 첫 카드 '여정 요약' 상단 top 정확히 0px 일치(사이드 padding-top 제거 · grid align-items:start)
   · v1.4.0-r2: Gemini 새 키 404 대응 모델 체인(3.5 Flash → 3 Flash → 3.5 Flash-Lite → flash-latest → …) · 404 대체 모델 힌트·429/503 폴백 · 긴 세로 캡처 조각 전송(최대 6장 · JPEG 0.85 · 1600px) · JSON 파싱 방어·원인별 안내
     · Apps Script 타임아웃 확대(health 25초 · push/pull 35초) 및 쉬운 지연 안내 · 백업 폴더 이름 「가족여행_백업」
   · v1.4.0-r3: 아이 모드 세로형(태블릿 800×1280 · 폰 412×915 · 360×800) 정렬 정리 — 상단 머리 좌우 끝선 일치 · 여행 고르기 칩 가로 가득 · 폰 날짜 줄 가로 스와이프(74px·라벨 한 줄) · 빈 하루 카드 가운데 정렬/그림 위치 수정 · 태블릿 세로 지도 캔버스 비율·다녀온 곳 카드 채움 · 내 용돈 2열 · 좁은 폰 핀치 안내 위치
   · v1.4.0-r4: 다른 탭(경비·짐·쇼핑)에도 경로 탭과 같은 딥 틸 히어로 헤더 적용(2안 · 숙소 스트립·여행 선택·D-day)
     · 히어로 부피 축소(폰 약 141→108px · 태블릿 가로 158→120px) — 상하 여백·서브 라벨·D-day 배지·숙소 스트립 슬림화 · 4탭 모두 같은 히어로 높이
   · v1.5.0: ⏰ 시간순 정렬 · ✈️ 항공·교통 요약·관리(flights 동기화) · 📍 일정 모달 미니 지도 위치 확인 · 엔화 등 외화 옆 한화 보조 표기
     · 🧮 환율 계산기(나라별 자동 통화 · 무료 공개 환율 API rates.js · 캐시/내장 폴백) · 🧾 정산 한 장 요약(인쇄·PDF·텍스트 복사)
   · v1.5.0-r1: 세로형(폰 412×915 · 태블릿 세로 800×1280) 정렬·간격 칼정렬 — 경로·경비·짐·쇼핑 탭 세로 리듬 통일(블록 12px · 묶음 8px · 머리→목록 10px)
     · 날짜 칩 ↔ 4버튼 8px · 4버튼 동일 4열 그리드 · 항공·교통 추가 바를 숙소 바와 같은 가로 꽉 찬 카드 바(44px)로 통일
     · DAY 헤더 2줄 구조(날짜·이름 / 일정 N곳 · 시간순 정렬 / 날 바꾸기) · 가로 1368×855 레이아웃 유지
   · v1.6.0: 📖 『추억 한 권』 PDF 내보내기 2종 선택형(📖 가족 통합 책자 · 🎒 LUKA 여행 일기장 — 표지 + DAY 1 ~ 마지막 날까지 날짜별 페이지 · 그날 사진 전부 격자 · 추억 지도 번호 핀)
     · 🎫 티켓 · 바우처 보관함(QR·바코드 캡처 오프라인 크게 보기) · 🗺️ 일정 사이 이동 메모·예상 시간 + 원터치 구글 지도 길찾기
     · 🛍️ 쇼핑 구매 확정(실제 가격·통화·결제 수단 수정 → 경비 자동 추가) · 🛒 일본 쇼핑리스트(japan-shopping)에서 가져오기
     · 💳 결제 수단 구분(현금 · 엄마 카드 · 아빠 카드 · 루카 용돈) 집계 · 💴 환전 현금 지갑(초기 환전 + 중간 인출(수입) − 현금 지출 = 남은 현금)
     · 부산단디고딕 · Gaegu(손글씨 캡션) · v1.5.0 레이아웃 유지
   · v1.7.0: 🛍️ 쇼핑 탭에 japan-shopping 기능 통합 — 📝 내 리스트 · 🗾 일본 추천템 도감(73종 · 사진 로컬 자산 assets/shop/items/ · 분류/매장 필터 · 검색 · 엔화+원화 · 구매 팁 · ＋ 리스트에 담기)
     · 📸 AI 제품/매대 사진 인식(Gemini API 키 · 404/429 폴백 모델 체인 · 결과 → 리스트 담기 / 바로 구매 기록) · 📍 숙소 근처 매장(돈키호테·드럭스토어·칼디·편의점 3사 구글 지도 검색)
   · v1.7.0-r1: 🛍️ 쇼핑 구매 확정 모달에 단가 · 개수(−/＋ 스테퍼) · 총 금액(단가 × 개수 자동 계산 · 직접 수정 가능) 추가
     · 경비에 총 금액 + 단가·개수 기록(이름에 `× N개`) · 쇼핑 카드 완료 배지에 `(N개)` 표시
   · v1.7.0-r2: 🛍️ 쇼핑 내 리스트를 위시리스트 | 구매완료로 분리 — 상단 세그먼트 전환 · 매장 칩 숫자 · ＋ 위시리스트(직접 입력 / 사진(캡처) 올리기) 통합 · 🛒 쇼핑 가져오기 버튼 제거
     · 캡처 분석이 구매처(store / storeName)를 자동 인식해 기존 매장 칩과 정규화 매칭(세븐↔세븐일레븐 등) · 없으면 새 매장 칩 자동 추가 + 활성화 + 토스트
   · v1.8.0: 단순·간편 UI/동선 대개편 — 한 줄 앱 바 + 한 줄 여행 바 + 4탭(경로·경비·짐·쇼핑) · 뚱뚱한 히어로/2~3단 요약 카드 제거
     · 경로: 날짜 칩(전체·미정·날짜) + 통합 ＋ 추가 시트 · 컴팩트 실제 지도(OSM) · 시간순 타임라인 카드(DAY 메뉴로 이름/날 바꾸기/정렬/추천/지도)
     · 경비: 요약 카드 1장(총 지출·남은 예산·가족/아이 소계) + 여행 예산 · ＋ 지출 기록(직접/영수증) · 보조 칩(환율 계산기·환전 지갑·정산 요약)
     · 쇼핑: 하위 전환·추천템 도감 제거 · 위시리스트/구매완료 + 📸 AI · 📍 매장 시트 + ＋ 위시리스트 · 단순 2줄 카드 · 하단 예상 합계
     · SW CORE 에서 쓰지 않는 추천템 도감 데이터(shop-data.js)와 사진 73장을 뺀다
     · v1.5.0~v1.7.0 기능(티켓 · 추억 한 권 PDF 2종 · 이동 메모/길찾기 · 구매 확정 단가×개수 · 캡처 구매처 자동 인식/칩 추가 · 아이 모드 · 드라이브 동기화) 그대로
   · v1.8.0-r1: 📄 숙소 · 티켓 예약서 PDF · 이미지 첨부(js/attach.js · vendor/pdf.min.js · vendor/pdf.worker.min.js)
     · 숙소 추가/고치기 모달에 예약 확인서 파일(여러 개 · PDF · 이미지) · 숙소 관리 시트 예약서 N 배지 · 여행 바 배지
     · 🎫 티켓 · 바우처 보관함 숙소 카테고리 · PDF 첨부 · 앱 안 PDF 미리보기(새 탭 열기 · 저장)
   · v1.8.0-r2: ✈️ 항공·교통 입력 개선 — 출발/도착 시각 <input type="time"> 네이티브 시간 선택 · 출발지/도착지 2칸(고정 →) · 구분 빠른 선택 칩(가는 편 · 오는 편 · 경유·이동)
   · v1.8.0-r3: ⌨️ 항공·교통 출발/도착 시각 숫자 4자리 입력(2005 → 20:05 · 905 → 09:05 · 범위 밖은 토스트로 차단)
     · 📲 모바일 체크인 링크(checkinUrl · http/https 만 허용 · https:// 자동 보정 · 항공·교통 관리/요약 바에서 바로 열기)
     · ✏️ 수정 · 🗑 삭제 아이콘 버튼(항공·교통 관리 · 숙소 관리 · 여행 목록)
   · v1.8.0-r5: 📸 AI 제품 인식으로 리스트에 담으면 올린 사진도 함께 저장(캡처 보관 · 위시리스트 카드 썸네일 · 크게 보기) · ＋ 위시리스트 사진(캡처) 올리기를 📸 AI 시트로 일원화 · 바로 구매 기록 후 구매완료에도 사진 유지
   · v1.8.0-r4: 📍 숙소 추가/수정 모달에 미니 위치 지도(검색 🔎 지도에서 찾기 · 후보 선택 · 핀 끌기/지도 탭 · 저장된 좌표 핀 복원) · 구글맵 링크(@lat,lng · !3d!4d · q/query/ll)에서 좌표 자동 추출 + 단축 링크 안내 · 숙소 주소→이름 보조 검색
   · v1.8.0-r6: 🛍️ 위시리스트와 📸 AI 일원화 — 쇼핑 탭 상단 📸 AI 도구 칩 제거(📍 매장만 남김) · ＋ 위시리스트 하나로 등록 통일(✏️ 직접 입력하기 / 📸 사진으로 자동 인식 & 담기)
   · v1.8.0-r7: 📍 숙소 추가/수정 모달 미니 위치 지도 피커 제거 · '구글지도 앱 주소 (선택)' 입력칸(공유 문구에서 https?:// URL 추출 · 순수 좌표 지원) · 단축 링크(maps.app.goo.gl 등)도 경고 없이 정상 연결 안내 · 🗺️ 구글지도에서 열기 도우미 버튼(주소가 있으면 열고, 비어 있으면 이름·위치로 검색) · 숙소 카드 stayMapLink 가 mapUrl 그대로 열기
     · 사진으로 자동 인식 & 담기: 클릭 즉시 사진 선택창을 먼저 띄워 모바일에서 씹히지 않게(시트 전환 전 동기 호출) · 사진을 고르면 📸 AI 시트 열고 자동으로 AI 인식 · 📷 다른 사진도 고르면 바로 인식 · 키 없으면 선택창 없이 설정 안내
     · 담기 · 사진 갱신 직후 뒤쪽 위시리스트(개수 · 새 카드 · 사진 썸네일) 즉시 갱신(FT.App.render)
     · 💴 쇼핑 카드 외화 가격 바로 밑에 실시간 한화 보조 줄(.v18-scard-krw · 환율 바뀌면 즉시 재계산 · 구매완료 실제 결제액에도 표시)
     · 🔎 사진에서 가격을 못 읽으면(priceJpy null) google_search 보조 호출로 일본 현지 판매가를 찾아 채움 → 「¥748 약 6,360원 · 웹 검색 참고가」 · 도구 400 시 지식 추정 폴백 · 실패해도 인식 결과는 그대로
   · v1.9.0: 📱 태블릿 반응형 레이아웃(S10+ · S9 세로 720+ · 가로 1000+)
     · 폰(≤719px)은 v1.8.0-r7 컴팩트 1열 그대로 · 태블릿 세로는 셸 760px · 시트 580px · 경비/쇼핑/짐 2열 카드
     · 태블릿 가로는 셸 1180px · 경로 탭 2열(지도+항공·숙소 정보 | 타임라인+여행일지) · 경비 2열 · 짐 분류 카드 3열 · 쇼핑 2~3열
   · v1.9.0: 📸 항공권 · 티켓 이미지 AI 자동 인식(FT.AI.analyzeTravelPass · Gemini)
     · 항공·교통 관리 · 항공·교통 추가 모달 · 🎫 티켓 보관함에 📸 이미지로 자동 등록 버튼
     · 왕복 항공권이면 가는편·오는편(legs 2개 이상)을 한 번에 인식 → 미리보기 시트에서 체크·날짜·시각 확인 → 모두 등록하기
     · 입장권·교통패스·바우처는 tickets 로 · 업로드한 사진도 티켓 보관함에 첨부(기본 켜짐)
   · v1.9.0-r1: 📖 『추억 한 권』 PDF — ✏️ 아이 이름 입력칸(PDF 전에 이름 변경 → 'OO의 오늘 생각' · 'OO 여행 일기장' 등) · 📸 날짜마다 사진 4장 골라 넣기(표지 대표는 여행 전체 중 4장)
   · v1.10.0: 📄 『추억 한 권』 1장 요약본 — A4 딱 1장(탭 3종 · 느낀 점 입력칸 · 체험 사진 2×2 · 날짜별 주요 활동)
     · v1.10.0-r1: 📄 1장 요약본 간소화 — 학교·학년/반/번호·보호자·서명 등 행정 양식 칸 모두 제거 · 여행 제목·기간·장소·작성과 주요 활동·체험 사진·느낀 점만 담백하게
     · v1.10.0-r2: 🛍️ AI 상품 사진 인식 가격 찾기 근본 수정 — google_search 그라운딩 모델 3개 순회(가격 null·빈 응답이어도 다음 모델) · 400/429/403 → 일반 지식 참고가 자동 폴백(source 'estimate') · 가격 파서 보강(¥·￥·円·엔·JPY·yen · 범위는 중간값 · 30~500,000엔 범위 필터) · 결과 카드에 가격 출처(웹 검색 참고가 / AI 참고 예상가)와 실패 원인 한 줄 표시 · sw 캐시 famtrip-v1.10.0-r2
   · v1.11.0: 📖 『추억 한 권』 📄 1장 요약본에 📔 아이 일기장 사진 첨부(최대 2장) — 고른 장수 0 / 1 / 2 에 따라 A4 1장 레이아웃 자동 전환(0장 = 깔끔 요약 · 1장 = 느낀 점 + 일기장 나란히 · 2장 = 일기장 2장 주인공형) · 설정 패널에 일기장 사진 고르기 · 고른 일기장 ID 는 localStorage(famtrip.book.v1) trips[].summary.diary 기억
   · v1.12.0: 🛍️ 쇼핑 사진 구글 드라이브 동기화(최대 640px JPEG 0.72 압축 · 기존 IndexedDB 사진 자동 업로드 · 다른 기기 자동 내려받기 · 삭제 시 드라이브 정리 · 구형 Apps Script 우아한 폴백) · 🔎 ＋ 위시리스트에서 상품 이름으로 Gemini 검색(원어 제품명 · 가격 · 구매처 · 사진 · 바로 담기)
   · v1.12.0-r1: 🏨 숙소 🚕 택시 보기 · 📋 입국서류 — 숙소에 우편번호 · 영문 주소 · 일본어 주소 · 전화번호(선택 입력)
     · 숙소 카드에 🚕 택시 보기(흰 바탕 고대비 전체 화면: このホテルまでお願いします + 호텔명 + 일본어 주소 + 우편번호 + 전화번호) · 📋 입국서류(호텔명 · 우편번호 · 영문 주소 · 전화번호 줄별 복사 + 전체 복사)
     · 값이 비면 조용히 「기간별 숙소 관리에서 주소 입력」 안내 → 숙소 수정 모달 · 구글 지도 검색 · 숙소 근처 매장 검색에 일본어 주소 우선 활용 · stays[] 드라이브 동기화에 새 필드 포함 · sw 캐시 famtrip-v1.12.0-r1 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r2: 🎨 앱 아이콘 교체 — 미니멀 2안 v2 (아빠 왼쪽 · 아들 가운데(노란 티) · 엄마 오른쪽 · 테라코타 코랄 종이비행기 약 1.7배 확대 · 더 굵고 큰 점선 궤적 · 파스텔 스카이 블루) · 아이콘 경로 캐시 버스팅 ?v=1120r2 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r3: 🌍 입국서류 · 택시 보기 세계 공통 — 일본 전용 문구 제거(입국신고서 · 영문 주소(입국신고서용) · 현지어 주소) · 🚕 택시 보기 상단 안내 문구를 나라별 현지 언어 12종(ja·en·zh-CN·zh-HK·zh-TW·th·vi·fr·es·it·de·ko)으로 자동 판별(여행 제목·주소 글자·지명 키워드) + 위쪽 칩으로 1탭 변경(숙소에 taxiLang 기억) · sw 캐시 famtrip-v1.12.0-r3 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r4: 🗺️ 일정 지도 위치 수정·검색 수정 — 검색어 정제(한·일 혼합 쉼표 문구 · 호선/호/역/출구/도보 노이즈 제거 · 현지 주소 구간 우선) · 숙소 자동 검색 우선순위 addressJa → addressEn → 주소+우편번호 → name → postalCode → place · mapUrl 좌표(@lat,lng · !3d!4d · q=lat,lng) 직접 인식 · 위치 수정에서 구글 지도 링크/위도,경도 붙여넣기 즉시 핀 이동 · 종크호텔 하카타 음차 별칭(ZONK hotel Hakata) · 검색 0건 안내 · sw 캐시 famtrip-v1.12.0-r4 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r5: 🚕 택시 보기 상단 언어 선택 칩 바 완전 제거 — 여행지·주소 글자로 자동 판별한 현지어 문구 한 줄만 깔끔하게 표시(자동 판별은 유지 · 예전 taxiLang 저장값은 무시) · sw 캐시 famtrip-v1.12.0-r5 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r6: 📱 태블릿에서 앱이 안 열리던 문제 대응 — 첫 화면을 막던 드라이브 쇼핑 사진 내려받기를 뒤로 미루고(js/photos.js) · 페이지 이동은 3초 안에 네트워크가 응답하지 않으면 캐시 화면을 먼저 연다(와이파이가 멈춘 경우에도 앱이 바로 열림) · sw 캐시 famtrip-v1.12.0-r6 (FT.VERSION v1.12.0 유지)
   · v1.12.0-r7: ☁️ 자동 실시간 동기화(Auto Pull) — 앱으로 돌아올 때(visibilitychange · focus · online)와 화면이 보이는 동안 20초마다 family_load 로 확인 · 미전송 수정이 없으면 팝업 없이 조용히 자동 반영 + 가벼운 토스트 · 미전송 수정이 있을 때만 확인 팝업 · 모달·입력 중 대기 · push 디바운스 3초→1.2초 · Apps Script 재배포 불필요 · sw 캐시 famtrip-v1.12.0-r7 (FT.VERSION v1.12.0 유지) */
const CACHE = 'famtrip-v1.12.0-r7';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/geo-data.js',
  './js/parser.js',
  './js/store.js',
  './js/rates.js',
  './js/sync.js',
  './js/sheet.js',
  './js/photos.js',
  './js/attach.js',
  './js/ai.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './js/travel-map.js',
  './js/demo.js',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './js/ui-kid.js',
  './js/ui-adult.js',
  './js/vault.js',
  './js/shop.js',
  './js/book.js',
  './js/app.js',
  './icons/icon-192.png?v=1120r2',
  './icons/icon-512.png?v=1120r2',
  './icons/apple-touch-icon.png?v=1120r2',
  './assets/fonts/busanM.woff2',
  './assets/fonts/busanB.woff2',
  './assets/fonts/Gaegu-Bold.woff2',
  './assets/demo-diary_day1.jpg',
  './assets/demo-diary_day2.jpg',
  './assets/captures/ticket-demo-qr.svg',
  './assets/geo/world-pacific.svg',
  './assets/geo/korea-shapes.svg',
  './assets/geo/korea-muni.svg',
  './assets/postcards/aquarium.svg',
  './assets/postcards/castle.svg',
  './assets/postcards/character-street.svg',
  './assets/postcards/family.svg',
  './assets/postcards/fireworks.svg',
  './assets/postcards/gacha.svg',
  './assets/postcards/hotel.svg',
  './assets/postcards/narita.svg',
  './assets/postcards/parade.svg',
  './assets/postcards/plane.svg',
  './assets/postcards/popcorn.svg',
  './assets/postcards/ramen.svg',
  './assets/postcards/room.svg',
  './assets/postcards/shopping.svg',
  './assets/postcards/skytree.svg',
  './assets/postcards/store.svg',
  './assets/postcards/temple.svg',
  './assets/postcards/tokyo-station.svg',
  './assets/postcards/train.svg',
  './assets/postcards/yokohama.svg',
  './assets/captures/cap-kitkat.svg',
  './assets/captures/cap-pass.svg',
  './assets/captures/cap-pikachu.svg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      // 하나가 실패해도 나머지는 그대로 캐시하고, 응답을 그대로 보관한다 (cache: 'reload' 로 최신을 받는다)
      return Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      // yuuunjk.github.io 아래 다른 앱 캐시는 건드리지 않는다 — famtrip- 접두사만
      keys.filter((k) => k.startsWith('famtrip-') && k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 앱 밖(드라이브·Gemini)으로 가는 요청은 건드리지 않는다

  const ourCache = () => caches.open(CACHE);

  if (req.mode === 'navigate') {
    // 페이지는 네트워크 우선, 없으면 캐시 (오프라인에서도 앱이 열린다)
    // v1.12.0-r6 — 네트워크가 오래 붙잡고 있으면(와이파이 끊김 등) 3초 뒤 캐시 화면을 먼저 연다
    e.respondWith((async () => {
      const c = await ourCache();
      const net = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          c.put('./index.html', copy).catch(() => {});
          return res;
        }
        return null;
      }).catch(() => null);
      const cached = (await c.match('./index.html')) || (await c.match('./'));
      if (!cached) {
        const hit = await net;
        if (hit) return hit;
        return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>우리 가족 여행 기록</title><body style="font-family:sans-serif;padding:24px">인터넷 연결을 확인한 뒤 다시 열어 주세요.</body>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      const first = await Promise.race([net, new Promise((res) => setTimeout(() => res(null), 3000))]);
      return first || cached;
    })());
    return;
  }

  // 정적 파일은 이 앱의 캐시 우선, 없으면 받아서 캐시
  e.respondWith(
    ourCache().then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        ourCache().then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});
