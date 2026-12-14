# Cloudflare 운영 대안

이 폴더는 기존 GitHub Pages 앱을 그대로 유지하는 예약 실행형 알림 서버입니다. 기존 Node 서버와 동일한 구독 API를 제공합니다. 이 버전은 아직 실제 Cloudflare 환경과 스마트폰에서 검증하지 않았습니다.

## 운영 준비
1. Cloudflare 계정의 Workers Free 및 D1 사용 가능 여부를 확인합니다. 유료 요금제로 변경하지 않습니다.
2. 이 폴더에서 npm install을 실행합니다. wrangler login으로 사용자가 직접 권한을 부여합니다.
3. npx wrangler d1 create inha-alrimi-push 명령으로 별도 D1을 생성하고 출력된 UUID만 wrangler.jsonc의 database_id에 적용합니다. 기존 서비스 DB는 건드리지 않습니다.
4. npx wrangler d1 migrations apply inha-alrimi-push --remote 로 초기 스키마를 적용합니다.
5. npx web-push generate-vapid-keys 를 최초 한 번 실행합니다. 비밀 키를 채팅이나 GitHub에 붙이지 않습니다. npx wrangler secret put VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT (관리자 연락처 mailto: 주소)로 설정합니다.
6. npm run deploy 를 실행합니다. 출력된 실제 HTTPS URL의 /health와 /key를 검사합니다.
7. 개발 브랜치 data/push-config.json의 server 값에 실제 HTTPS URL을 설정하고 앱 검증을 수행합니다. 실기기 검증 전에 main으로 병합하지 않습니다.

## 제한 및 확인
5분 예약 실행, 최대 구독 10개, 실행당 전송 시도 2개로 시작합니다. 무료 CPU 제한과 원본 갱신 지연으로 수신 시간이 보장되지 않습니다. 전송 응답이 성공했더라도 기기 수신 보장은 아닙니다. 실제 알림 허용 및 구독, 앱 종료 상태 수신, 학급 변경과 해제를 검증해야 합니다. 예약 실행은 배포 후 작동하며 별도 상시 PC는 필요 없습니다. 개인정보와 키는 D1/Worker secrets에만 보관합니다. 이 방식은 기존 Node 서버의 대안이며 양쪽을 동시에 연결하지 않습니다.
