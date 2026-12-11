# 수료식 영상 제작 스킬

사진과 교육생의 말로 2분 남짓한 수료식 영상을 만드는 Claude 스킬입니다.

- `graduation-video`: Claude 스킬과 영상 틀

## 설치

영상_삼성 폴더를 Claude 앱의 Code 탭에서 열고 이렇게 부탁합니다.

> https://github.com/samsungknda/graduation-video-guide 이 저장소를 받아서 graduation-video 폴더를 지금 폴더의 .claude\skills\graduation-video에 넣어 줘.

필요한 프로그램은 Git, Node.js(22 이상), FFmpeg, Chrome입니다. 로고는 들어 있지 않으며 담당자에게 따로 받습니다.

### 권장: HyperFrames 플러그인

기본 틀은 과정과 상관없이 쓸 수 있습니다. 과정에 맞는 현장 효과음이나 틀에 없는 움직임을 더하려면 [HyperFrames 플러그인](https://github.com/heygen-com/hyperframes)도 설치합니다.

> HyperFrames 플러그인을 설치해 줘. 공식 저장소는 https://github.com/heygen-com/hyperframes 야. 플러그인 설치가 안 되면 npx --yes hyperframes@0.9.38 skills update 로 설치해 줘.

사진, 교육생의 말, 음악은 이 저장소에 올리지 마세요.
