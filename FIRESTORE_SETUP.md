# Firestore の設定（プロフィール・フレンド機能）

`firestore.rules` を Firebase コンソールの Firestore Database → ルールに公開してください（または Firebase CLI でデプロイ）。このルールはログインユーザーのみプロフィール検索を許可し、履歴は本人または「履歴を見せる」を有効にしたフレンドだけが読めるようにします。フレンドの承認時は、申請の承認と関係の作成を同じ Firestore transaction で行います。

機能を使うには Firebase Authentication で Google ログインを有効にし、Firestore Database を作成してルールを反映します。未ログインでもプロフィール設定と既存のタイマー・履歴は端末内で利用できますが、フレンド検索・申請・クラウド公開はGoogleログイン後に使用できます。
