# 動作確認

Node.js 24 と Java 21、Chromium、Firebase CLI を使用します。

1. npm ci を実行し、npm test で抽選や配点、非公開情報と記事を検査します。
2. npm run build の後に python3 -m http.server 3520 --directory docs を起動します。
3. firebase emulators:start --only database --project demo-7724 を別ターミナルで実行します。
4. npm run test:browser で、練習、オフライン再読込、招待、立候補、捜索、得点、再接続を確認します。CHROME 環境変数で Chromium のパスを指定できます。

テスト用の匿名 ID は 127.0.0.1 の ?emulator でのみ使用できます。本番のデータベースには接続しません。
