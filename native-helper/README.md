# My Study Aide 전체 분석 보조 프로그램

1. ZIP 전체를 압축 해제하고 Install.exe를 실행합니다.
2. 확장프로그램 → 크게 열기 → 영상 전체 분석 → 보조 프로그램 연결의 확장 ID를 붙여넣습니다.
3. 연결 버튼을 누르고 확장프로그램에서 연결 확인을 누릅니다.
4. 음성 분석 또는 자막 분석을 선택해 영상 링크를 분석합니다. 재생은 필요하지 않습니다.

Windows x64용입니다. Python을 따로 설치할 필요가 없습니다. 파일은 사용자 LocalAppData/MyStudyAideHelper/0.1.8에 복사되고 Chrome/Edge의 사용자별 Native Messaging 등록만 추가합니다. 연결 해제 버튼은 등록만 제거하며 강의 자료는 유지됩니다.

yt-dlp, faster-whisper, CTranslate2, Silero VAD, Deno 등 무료 오픈소스를 사용합니다. 모델은 첫 음성 분석 시 내려받아 PC에 캐시합니다. 유료 AI API나 자체 전사 서버를 사용하지 않습니다. 링크 서비스와 모델 호스팅 서비스에는 일반 다운로드 요청이 발생합니다.

다운로드·접근이 허용된 개별 공개 영상에 사용하세요. 계정 쿠키를 읽지 않고 DRM·로그인·접근 제한을 우회하지 않습니다. 자막이 없는 영상은 음성 분석을 선택하세요. 제공 자막과 자동 생성 자막을 구분합니다. 모든 사이트·영상에서의 동작을 보장하지 않습니다.

임시 오디오는 처리 후 삭제합니다. 전사문과 생성 자료는 확장프로그램에 저장됩니다. 제공/자동 자막 자체에도 오류가 있을 수 있습니다. 분석은 길이·모델·PC에 따라 시간이 걸리며 반드시 실시간보다 빠르다고 보장하지 않습니다.

개발: Python 3.12 / pip install -r requirements.txt / python -m unittest discover -s native-helper / python native-helper/build_helper.py
