# Spacola 1991

**[GitHub Pages에서 브라우저로 Spacola 플레이하기](https://mamekudz.github.io/Spacola-Original-1991/?lang=ko-KR)**

[English](README.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Русский](README.ru-RU.md) · [简体中文](README.zh-CN.md)

1991년 Atari ST용 흑백 게임을 브라우저로 재현했습니다. 64개 항성계를 오가며 화물을 운송하세요.

F1을 누르면 항성계 지도가 열립니다. 마우스로 조준하고 왼쪽 버튼으로 발사하며 오른쪽 버튼으로 가속합니다. 휴대폰과 태블릿에서는 손가락을 끌어 조준하고 조종석 아래의 버튼을 사용하세요.

로컬에서 플레이하려면 정적 HTTP 서버의 루트를 `docs/`로 설정하세요. GitHub Pages에서도 `main` 브랜치의 같은 폴더를 사용합니다. 원작의 효과음과 엔진 소리가 포함되어 있습니다. 자동 재생이 차단되면 타이틀 화면을 눌러 음악을 재생하세요.

**원작 Atari의 화면 움직임을 재현하려면 모니터가 지원할 경우 70 Hz를 선택하세요.** 71.2 Hz 흑백 SM124에서 Spacola는 보통 수직 귀선 두 번마다 화면을 바꿔 초당 약 35.6장의 게임 화면을 표시했습니다. 브라우저는 화면 주기를 측정하고 그 정수배가 원래 게임 프레임 시간과 2% 이내로 일치하면 동기화합니다. 70 Hz에서는 각 프레임이 정확히 두 번 표시됩니다(초당 35프레임, 원작보다 약 1.7% 느림). 60 Hz에서는 초당 35.6프레임을 유지하므로 각 화면이 한 번 또는 두 번 표시되어 움직임이 조금 고르지 않게 보일 수 있습니다.

[별자리 항해록 (PDF)](docs/books/Spacola-ko-KR.pdf)
