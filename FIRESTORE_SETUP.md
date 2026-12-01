# Firestore の設定（プロフィール・フレンド機能）

Firebaseコンソールの Firestore Database → ルールに `firestore.rules` の内容を貼り付けて公開してください（または Firebase CLI でデプロイ）。このルールはログインユーザーのみプロフィール検索を許可し、履歴は本人または「履歴を見せる」を有効にしたフレンドだけが読めるようにします。

フレンド関係は `users/{uid}/friends/{friendUid}` に両方向のドキュメントとして保存します。これによりルール内でUIDを文字列結合せずに関係を検証できます。申請承認時は、申請を accepted に更新し、両者のフレンドドキュメントを同じ Firestore transaction で作成します。

機能を使うには Firebase Authentication で Google ログインを有効にし、Firestore Database を作成してルールを反映します。未ログインでもプロフィール設定とタイマー・履歴は端末内で利用できますが、フレンド検索・申請・クラウド公開はGoogleログイン後に使用できます。
