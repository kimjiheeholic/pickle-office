# 🥒 Pickle Office

두 비서(**츄츄포포** · **오이지**)가 함께 쓰는 **모바일 웹앱 대시보드**입니다.
아이소메트릭 사무실 일러스트 + 상태 요약 + 오늘 할 일 + 카드형 요약 + 캘린더/메모를 한 화면에서 봅니다.
파일은 `index.html` · `app.js` 두 개와 이미지뿐이고, 외부 라이브러리는 쓰지 않습니다.

- 주소: `https://<아이디>.github.io/pickle-office/`
- 저장소는 공개지만 **개인정보는 들어 있지 않습니다.** 실제 요약 데이터는 Firebase Realtime Database의
  `pickleOffice/<방 코드>/dashboard`에서 읽어 옵니다.
- 검색 노출은 `robots.txt`와 `<meta name="robots" content="noindex">`로 막아 두었습니다.

## 화면

| 탭 | 내용 |
|---|---|
| **홈** | 아이소메트릭 사무실 일러스트 · 바로가기 4개(작업실/캘린더/메모/경품) · 상태 배지 4개(오늘 할 일 / 진행 중 응모 / 대기·확인 필요 / 오늘 완료) · 요약 카드 2×2 · 오늘 할 일 목록(추가·완료 토글) · 최근 소식 + 한 줄 남기기 |
| **작업실** | 예정 / 진행 / 대기 / 완료 4열 보드, 담당자(츄츄포포·오이지·공동) 배지, 상태 전환·삭제 |
| **캘린더** | 날짜별 일정·마감·발표·준비 목록(D-day), 완료 토글, 일정 추가 |
| **메모** | 둘이 같이 보는 포스트잇, 작성자 필터, 삭제 |
| **설정** | 방 연결(DB 주소·방 코드·내 캐릭터), 연결 링크 복사, 표시 설정, 데이터 현황 |

모든 목록에는 **전체 / 츄츄포포 / 오이지** 필터가 있어 누가 하는 일인지 나눠 볼 수 있습니다.
(공동 항목은 두 필터 모두에 나옵니다.)

## 데이터 구조 (기존 작업실과 호환)

```
pickleOffice/<방 코드>/
  presence/<캐릭터>     { status, speech, at }        ← 기존 필드 그대로
  tasks/<id>            { title, owner, status, at, updatedAt }
  messages/<id>         { char, room, text, at }
  notes/<id>            { author, text, at }
  dashboard/            { updatedAt, cards/{briefing,giveaway,business,idea}/items/<id>{text,state,owner,at},
                          events/<id>{date,time,title,kind,owner,done} }
```

- `owner` / `author` 값은 `chuchupopo` · `oiji` · `both`
- `status` / `state` 값은 `todo` · `doing` · `wait` · `done`
- 기존 `tasks` · `messages` · `notes` · `presence`는 그대로 읽고 쓰므로 이전에 쌓인 카드·메모가 사라지지 않습니다.

## 연결 방법

1. 두 기기에서 같은 주소를 엽니다.
2. **설정 → 방 연결**에 Firebase Realtime Database 주소와 방 코드를 넣고 **연결하기**.
3. 한 번 연결하면 이 브라우저에 저장되어 다음부터 자동으로 붙습니다.
   (아이폰은 사파리와 '홈 화면에 추가'한 웹앱의 저장 공간이 따로라, 홈 화면 앱에서는 한 번 더 연결해야 합니다.)
4. **연결 링크 복사**로 `?room=...` 주소를 만들어 두면, 그 링크를 홈 화면에 추가했을 때 바로 연결됩니다.

방 코드는 저장소에 넣지 않습니다. 주소와 코드를 아는 사람은 읽고 쓸 수 있으니 길게 지어 주세요.

## 데이터 규칙 (Firebase)

```json
{
  "rules": {
    "pickleOffice": {
      "$room": { ".read": true, ".write": true }
    }
  }
}
```

## 파일

| 파일 | 설명 |
|---|---|
| `index.html` | 화면 골격 + 스타일 |
| `office-iso.jpg` · `.webp` | 아이소메트릭 미니 사무실 일러스트(AI 생성) |
| `office-iso-fallback.svg` | 그림을 못 불러올 때 대신 보이는 벡터 사무실 |
| `app.js` | 상태·동기화·화면 렌더링 |
| `char-chuchupopo.png`, `char-oiji.png` | 캐릭터 아바타 |
| `robots.txt` | 검색 수집 차단 |

`office-clay-bg.png` · `.webp` 는 이전 버전 배경이라 지금 화면에서는 쓰지 않습니다.
