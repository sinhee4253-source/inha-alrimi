# 인하부고 알리미 4.0 Android preview

기존 GitHub Pages/PWA 3.9는 변경하지 않는다. Android 8.0 이상용 별도 앱이다.

- 오늘 시간표: Android 네이티브 UI, 학급별 공개 자료, 한국 시간, 날짜별 캐시.
- 홈 화면 위젯: 앱에서 학급 설정 후 추가. 앱 실행 및 Android JobScheduler로 자료를 갱신한다.
- 시간표 변경 알림: 사용자가 기기 설정에서 활성화하고 권한을 허용할 때만 오늘의 실제 수업 목록 변경을 알려 준다. 최초 수집, 다른 날짜, 오래된 자료에는 알리지 않는다. 30분 주기는 요청 주기이며 Android 절전 정책에 따라 지연된다.
- 전체 기능: 기존 HTTPS 웹앱을 WebView에서 연다. 완전 네이티브 포팅은 아니다.
- 기존 웹앱 저장소와 APK 저장소는 별개. 기존 앱 설정에서 JSON 백업을 만들고 Android 앱 전체 기능의 설정에서 가져오기를 선택한다. 실제 기기에서 복원 성공 여부는 검증해야 한다.
- 배포: GitHub Actions의 debug APK 아티팩트. 테스트 서명 사용, Play 스토어 등록 없음. 운영 서명 및 실기기 검증 전에 정식 배포하지 않는다.

Build: JDK 17, Android SDK 35, Gradle 8.9, Android Gradle Plugin 8.7.3. `gradle -p android :app:assembleDebug :app:lintDebug`.
