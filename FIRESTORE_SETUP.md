# Firestore の設定（プロフィール・フレンド機能）

Firebaseコンソールの Firestore Database → ルールに `firestore.rules` の内容を貼り付けて公開してください（または Firebase CLI でデプロイ）。このルールは `detox-smartphone-date2` データベースを対象にしています。

曜日ごとのデトックス目標時間は `users/{uid}/goals/daily` の `weeklyDetoxGoalMinutes` に、日曜を `0`、月曜を `1`、…、土曜を `6` とする分数のマップとして保存されます。本人と確認済みフレンドだけが読み取れ、書き込みは本人だけに許可されます。既存の `dailyDetoxGoalMinutes` は旧バージョンとの互換性のため引き続き保存されます。過去の一日目標しかないアカウントは、初回同期時に同じ値を全曜日へ引き継ぎます。

フレンド関係は `users/{uid}/friends/{friendUid}` に両方向のドキュメントとして保存します。これによりルール内でUIDを文字列結合せずに関係を検証できます。申請承認時は、申請を accepted に更新し、両者のフレンドドキュメントを同じ Firestore transaction で作成します。

機能を使うには Firebase Authentication で Google ログインを有効にし、Firestore Database を作成してルールを反映します。未ログインでもプロフィール設定とタイマー・履歴は端末内で利用できますが、フレンド検索・申請・クラウド同期はGoogleログイン後に使用できます。
