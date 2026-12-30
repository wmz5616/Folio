export type MobileLocale = "zh-CN" | "zh-TW" | "en" | "ja" | "ko";

export interface MobileMessages {
  home: string;
  explore: string;
  create: string;
  reels: string;
  profile: string;
  messages: string;
  notifications: string;
  settings: string;
  login: string;
  register: string;
  forgotPassword: string;
  createNewAccount: string;
  usernameOrEmail: string;
  email: string;
  verificationCode: string;
  sendCode: string;
  fullName: string;
  username: string;
  password: string;
  newPassword: string;
  resetPassword: string;
  backToLogin: string;
  follow: string;
  following: string;
  requested: string;
  messageBtn: string;
  posts: string;
  followers: string;
  followingCount: string;
  saved: string;
  likes: string;
  comments: string;
  addComment: string;
  postAction: string;
  sendAction: string;
  deleteAction: string;
  editPost: string;
  saveChanges: string;
  cancel: string;
  share: string;
  story: string;
  postTab: string;
  pickFromLibrary: string;
  takePhoto: string;
  captionPlaceholder: string;
  locationPlaceholder: string;
  searchPlaceholder: string;
  messagePlaceholder: string;
  followRequests: string;
  confirm: string;
  reject: string;
  noPosts: string;
  noNotifications: string;
  noMessages: string;
  noResults: string;
  tabTop: string;
  tabAccounts: string;
  tabReels: string;
  tabTags: string;
  tabAudio: string;
  tabPlaces: string;
  clearFilter: string;
  editProfile: string;
  changePhoto: string;
  bio: string;
  website: string;
  privateAccount: string;
  darkMode: string;
  language: string;
  changePassword: string;
  currentPassword: string;
  deleteAccount: string;
  logout: string;
  yourStory: string;
  replyToStory: string;
  replySent: string;
  deleteStory: string;
  replyAction: string;
  replyingTo: string;
  seenBy: string;
  viewersTitle: string;
  noViewersYet: string;
  reactionSent: string;
  errorTitle: string;
  successTitle: string;
  permissionTitle: string;
  cameraPermissionRequired: string;
  libraryPermissionRequired: string;
  loginFailed: string;
  registerFailed: string;
  actionFailed: string;
  uploadFailed: string;
  sendFailed: string;
  storyPublishFailed: string;
  postPublishFailed: string;
  fillAllFields: string;
  enterEmailFirst: string;
  passwordTooShort: string;
  codeSent: string;
  passwordResetSuccess: string;
  profileUpdated: string;
  avatarUpdated: string;
  passwordChanged: string;
  deleteAccountConfirm: string;
  deletePostConfirm: string;
  deleteStoryConfirm: string;
  unsendMessage: string;
  unsendConfirm: string;
  sharedPost: string;
  videoReel: string;
  watchVideo: string;
  notifLike: string;
  notifComment: string;
  notifReply: string;
  notifCommentLike: string;
  notifFollow: string;
  notifStoryLike: string;
  notifMention: string;
  notifDefault: string;
  newPost: string;
  next: string;
  recents: string;
  select: string;
  tapToAddMedia: string;
  live: string;
  shareTo: string;
  searchUsersPlaceholder: string;
  addNotePlaceholder: string;
  sent: string;
  copyLink: string;
  recentChats: string;
  viewProfile: string;
  sharePost: string;
  moreOptions: string;
  allCaughtUp: string;
  allCaughtUpDesc: string;
  deleteCommentConfirm: string;
}

export const MOBILE_MESSAGES: Record<MobileLocale, MobileMessages> = {
  "zh-CN": {
    home: "首页",
    explore: "探索",
    create: "创建",
    reels: "Reels",
    profile: "主页",
    messages: "私信",
    notifications: "通知",
    settings: "设置",
    login: "登录",
    register: "注册",
    forgotPassword: "忘记密码？",
    createNewAccount: "创建新账户",
    usernameOrEmail: "用户名或电子邮箱",
    email: "电子邮箱",
    verificationCode: "6 位邮箱验证码",
    sendCode: "获取验证码",
    fullName: "全名",
    username: "用户名",
    password: "密码",
    newPassword: "新密码（至少 6 位）",
    resetPassword: "重置密码",
    backToLogin: "返回登录",
    follow: "关注",
    following: "已关注",
    requested: "已请求",
    messageBtn: "发消息",
    posts: "帖子",
    followers: "粉丝",
    followingCount: "关注",
    saved: "收藏",
    likes: "次赞",
    comments: "评论",
    addComment: "添加评论...",
    postAction: "发布",
    sendAction: "发送",
    deleteAction: "删除",
    editPost: "编辑帖子",
    saveChanges: "保存",
    cancel: "取消",
    share: "分享",
    story: "快拍",
    postTab: "帖子",
    pickFromLibrary: "从相册选择",
    takePhoto: "拍摄照片",
    captionPlaceholder: "写一段配文...",
    locationPlaceholder: "添加地点（可选）",
    searchPlaceholder: "搜索用户或 #标签...",
    messagePlaceholder: "发消息...",
    followRequests: "关注请求",
    confirm: "确认",
    reject: "删除",
    noPosts: "暂无帖子",
    noNotifications: "暂无通知",
    noMessages: "暂无私信会话",
    noResults: "未找到匹配结果",
    tabTop: "综合",
    tabAccounts: "账号",
    tabReels: "Reels",
    tabTags: "标签",
    tabAudio: "音频",
    tabPlaces: "地点",
    clearFilter: "清除筛选",
    editProfile: "编辑资料",
    changePhoto: "更换头像",
    bio: "个人简介",
    website: "网站",
    privateAccount: "私密账户",
    darkMode: "深色模式",
    language: "应用语言",
    changePassword: "修改密码",
    currentPassword: "当前密码",
    deleteAccount: "永久注销账户",
    logout: "退出登录",
    yourStory: "你的快拍",
    replyToStory: "回复快拍...",
    replySent: "已发送回复",
    deleteStory: "删除快拍",
    replyAction: "回复",
    replyingTo: "正在回复",
    seenBy: "次观看",
    viewersTitle: "观看者",
    noViewersYet: "暂时还没有人看过",
    reactionSent: "已发送反应",
    errorTitle: "出错了",
    successTitle: "已完成",
    permissionTitle: "需要权限",
    cameraPermissionRequired: "请授予相机访问权限以拍摄照片。",
    libraryPermissionRequired: "请授予相册访问权限以选择图片。",
    loginFailed: "登录失败，请检查账号和密码。",
    registerFailed: "注册失败，请检查输入信息。",
    actionFailed: "操作失败，请稍后重试。",
    uploadFailed: "上传失败，请检查网络后重试。",
    sendFailed: "发送失败，请稍后重试。",
    storyPublishFailed: "快拍发布失败，请稍后重试。",
    postPublishFailed: "帖子发布失败，请稍后重试。",
    fillAllFields: "请完整填写所有必填项。",
    enterEmailFirst: "请先输入电子邮箱。",
    passwordTooShort: "新密码至少需要 6 位字符。",
    codeSent: "验证码已发送",
    passwordResetSuccess: "密码已重置，请使用新密码登录。",
    profileUpdated: "个人资料已保存。",
    avatarUpdated: "头像已更新。",
    passwordChanged: "密码修改成功。",
    deleteAccountConfirm: "注销后将永久删除你的所有数据且无法恢复，确定继续吗？",
    deletePostConfirm: "确定要删除这条帖子吗？此操作无法撤销。",
    deleteStoryConfirm: "确定要删除这条快拍吗？",
    unsendMessage: "撤回消息",
    unsendConfirm: "确定要撤回这条消息吗？",
    sharedPost: "分享了一篇帖子",
    videoReel: "视频 Reel",
    watchVideo: "播放视频",
    notifLike: "赞了你的帖子",
    notifComment: "评论了你的帖子",
    notifReply: "回复了你的评论",
    notifCommentLike: "赞了你的评论",
    notifFollow: "开始关注你",
    notifStoryLike: "赞了你的快拍",
    notifMention: "在帖子中提到了你",
    notifDefault: "与你互动了",
    newPost: "新帖子",
    next: "继续",
    recents: "最近",
    select: "选择",
    tapToAddMedia: "点击相册或相机添加照片或视频",
    live: "直播",
    shareTo: "分享给",
    searchUsersPlaceholder: "搜索用户...",
    addNotePlaceholder: "写一段附言（可选）...",
    sent: "已发送",
    copyLink: "复制链接",
    recentChats: "最近聊天",
    viewProfile: "查看主页",
    sharePost: "分享帖子",
    moreOptions: "更多选项",
    allCaughtUp: "你已看完所有新动态",
    allCaughtUpDesc: "你已浏览完所有帖子",
    deleteCommentConfirm: "确定要删除这条评论吗？",
  },
  "zh-TW": {
    home: "首頁",
    explore: "探索",
    create: "建立",
    reels: "Reels",
    profile: "個人檔案",
    messages: "訊息",
    notifications: "通知",
    settings: "設定",
    login: "登入",
    register: "註冊",
    forgotPassword: "忘記密碼？",
    createNewAccount: "建立新帳號",
    usernameOrEmail: "用戶名稱或電子郵件",
    email: "電子郵件",
    verificationCode: "6 位數驗證碼",
    sendCode: "取得驗證碼",
    fullName: "全名",
    username: "用戶名稱",
    password: "密碼",
    newPassword: "新密碼（至少 6 位）",
    resetPassword: "重設密碼",
    backToLogin: "返回登入",
    follow: "追蹤",
    following: "追蹤中",
    requested: "已提出要求",
    messageBtn: "傳訊息",
    posts: "貼文",
    followers: "粉絲",
    followingCount: "追蹤中",
    saved: "已珍藏",
    likes: "個讚",
    comments: "留言",
    addComment: "新增留言...",
    postAction: "發佈",
    sendAction: "傳送",
    deleteAction: "刪除",
    editPost: "編輯貼文",
    saveChanges: "儲存",
    cancel: "取消",
    share: "分享",
    story: "限時動態",
    postTab: "貼文",
    pickFromLibrary: "從相簿選擇",
    takePhoto: "拍攝照片",
    captionPlaceholder: "撰寫說明文字...",
    locationPlaceholder: "新增地點（選填）",
    searchPlaceholder: "搜尋用戶或 #標籤...",
    messagePlaceholder: "傳送訊息...",
    followRequests: "追蹤要求",
    confirm: "確認",
    reject: "刪除",
    noPosts: "尚無貼文",
    noNotifications: "尚無通知",
    noMessages: "尚無訊息",
    noResults: "找不到符合的結果",
    tabTop: "熱門",
    tabAccounts: "帳號",
    tabReels: "Reels",
    tabTags: "標籤",
    tabAudio: "音訊",
    tabPlaces: "地標",
    clearFilter: "清除篩選",
    editProfile: "編輯個人檔案",
    changePhoto: "更換大頭貼照",
    bio: "個人簡介",
    website: "網站",
    privateAccount: "不公開帳號",
    darkMode: "深色模式",
    language: "語言",
    changePassword: "變更密碼",
    currentPassword: "目前密碼",
    deleteAccount: "永久刪除帳號",
    logout: "登出",
    yourStory: "你的限時動態",
    replyToStory: "回覆限時動態...",
    replySent: "已傳送回覆",
    deleteStory: "刪除限時動態",
    replyAction: "回覆",
    replyingTo: "正在回覆",
    seenBy: "次觀看",
    viewersTitle: "觀看者",
    noViewersYet: "暫時還沒有人看過",
    reactionSent: "已傳送反應",
    errorTitle: "發生錯誤",
    successTitle: "已完成",
    permissionTitle: "需要權限",
    cameraPermissionRequired: "請允許相機權限以拍攝照片。",
    libraryPermissionRequired: "請允許相簿權限以選擇圖片。",
    loginFailed: "登入失敗，請檢查帳號與密碼。",
    registerFailed: "註冊失敗，請檢查輸入資料。",
    actionFailed: "操作失敗，請稍後再試。",
    uploadFailed: "上傳失敗，請檢查網路後再試。",
    sendFailed: "傳送失敗，請稍後再試。",
    storyPublishFailed: "限時動態發佈失敗，請稍後再試。",
    postPublishFailed: "貼文發佈失敗，請稍後再試。",
    fillAllFields: "請完整填寫所有必填欄位。",
    enterEmailFirst: "請先輸入電子郵件。",
    passwordTooShort: "新密碼至少需要 6 個字元。",
    codeSent: "驗證碼已傳送",
    passwordResetSuccess: "密碼已重設，請使用新密碼登入。",
    profileUpdated: "個人檔案已儲存。",
    avatarUpdated: "大頭貼照已更新。",
    passwordChanged: "密碼變更成功。",
    deleteAccountConfirm: "刪除後將永久移除你的所有資料且無法復原，確定要繼續嗎？",
    deletePostConfirm: "確定要刪除這則貼文嗎？此動作無法復原。",
    deleteStoryConfirm: "確定要刪除這則限時動態嗎？",
    unsendMessage: "收回訊息",
    unsendConfirm: "確定要收回這則訊息嗎？",
    sharedPost: "分享了一則貼文",
    videoReel: "影片 Reel",
    watchVideo: "播放影片",
    notifLike: "讚了你的貼文",
    notifComment: "在你的貼文留言",
    notifReply: "回覆了你的留言",
    notifCommentLike: "讚了你的留言",
    notifFollow: "開始追蹤你",
    notifStoryLike: "讚了你的限時動態",
    notifMention: "在貼文中提及了你",
    notifDefault: "與你互動了",
    newPost: "新貼文",
    next: "繼續",
    recents: "最近",
    select: "選擇",
    tapToAddMedia: "點擊相簿或相機新增照片或影片",
    live: "直播",
    shareTo: "分享給",
    searchUsersPlaceholder: "搜尋用戶...",
    addNotePlaceholder: "撰寫附言（選填）...",
    sent: "已傳送",
    copyLink: "複製連結",
    recentChats: "最近聊天",
    viewProfile: "查看個人檔案",
    sharePost: "分享貼文",
    moreOptions: "更多選項",
    allCaughtUp: "你已看完所有新動態",
    allCaughtUpDesc: "你已瀏覽完所有貼文",
    deleteCommentConfirm: "確定要刪除這則留言嗎？",
  },
  en: {
    home: "Home",
    explore: "Explore",
    create: "Create",
    reels: "Reels",
    profile: "Profile",
    messages: "Messages",
    notifications: "Notifications",
    settings: "Settings",
    login: "Log in",
    register: "Sign up",
    forgotPassword: "Forgot password?",
    createNewAccount: "Create new account",
    usernameOrEmail: "Username or email",
    email: "Email",
    verificationCode: "6-digit code",
    sendCode: "Send code",
    fullName: "Full name",
    username: "Username",
    password: "Password",
    newPassword: "New password (min 6)",
    resetPassword: "Reset password",
    backToLogin: "Back to login",
    follow: "Follow",
    following: "Following",
    requested: "Requested",
    messageBtn: "Message",
    posts: "Posts",
    followers: "Followers",
    followingCount: "Following",
    saved: "Saved",
    likes: "likes",
    comments: "Comments",
    addComment: "Add a comment...",
    postAction: "Post",
    sendAction: "Send",
    deleteAction: "Delete",
    editPost: "Edit post",
    saveChanges: "Save",
    cancel: "Cancel",
    share: "Share",
    story: "Story",
    postTab: "Post",
    pickFromLibrary: "Choose from library",
    takePhoto: "Take photo",
    captionPlaceholder: "Write a caption...",
    locationPlaceholder: "Add location (optional)",
    searchPlaceholder: "Search users or #tags...",
    messagePlaceholder: "Message...",
    followRequests: "Follow requests",
    confirm: "Confirm",
    reject: "Delete",
    noPosts: "No posts yet",
    noNotifications: "No notifications yet",
    noMessages: "No messages yet",
    noResults: "No results found",
    tabTop: "Top",
    tabAccounts: "Accounts",
    tabReels: "Reels",
    tabTags: "Tags",
    tabAudio: "Audio",
    tabPlaces: "Places",
    clearFilter: "Clear filter",
    editProfile: "Edit profile",
    changePhoto: "Change photo",
    bio: "Bio",
    website: "Website",
    privateAccount: "Private account",
    darkMode: "Dark mode",
    language: "Language",
    changePassword: "Change password",
    currentPassword: "Current password",
    deleteAccount: "Delete account permanently",
    logout: "Log out",
    yourStory: "Your story",
    replyToStory: "Send message...",
    replySent: "Reply sent",
    deleteStory: "Delete story",
    replyAction: "Reply",
    replyingTo: "Replying to",
    seenBy: "views",
    viewersTitle: "Viewers",
    noViewersYet: "No viewers yet",
    reactionSent: "Reaction sent",
    errorTitle: "Error",
    successTitle: "Done",
    permissionTitle: "Permission required",
    cameraPermissionRequired: "Camera access is required to take a photo.",
    libraryPermissionRequired: "Photo library access is required to select images.",
    loginFailed: "Login failed. Please check your credentials.",
    registerFailed: "Registration failed. Please check your details.",
    actionFailed: "Something went wrong. Please try again.",
    uploadFailed: "Upload failed. Please check your connection and try again.",
    sendFailed: "Failed to send. Please try again.",
    storyPublishFailed: "Failed to publish story. Please try again.",
    postPublishFailed: "Failed to publish post. Please try again.",
    fillAllFields: "Please fill in all required fields.",
    enterEmailFirst: "Please enter your email address first.",
    passwordTooShort: "New password must be at least 6 characters.",
    codeSent: "Verification code sent",
    passwordResetSuccess: "Password reset successfully. Please log in.",
    profileUpdated: "Profile saved.",
    avatarUpdated: "Profile photo updated.",
    passwordChanged: "Password updated.",
    deleteAccountConfirm: "This will permanently delete your account and all data. Continue?",
    deletePostConfirm: "Are you sure you want to delete this post?",
    deleteStoryConfirm: "Are you sure you want to delete this story?",
    unsendMessage: "Unsend message",
    unsendConfirm: "Are you sure you want to unsend this message?",
    sharedPost: "Shared a post",
    videoReel: "Video Reel",
    watchVideo: "Play video",
    notifLike: "liked your post",
    notifComment: "commented on your post",
    notifReply: "replied to your comment",
    notifCommentLike: "liked your comment",
    notifFollow: "started following you",
    notifStoryLike: "liked your story",
    notifMention: "mentioned you in a post",
    notifDefault: "interacted with you",
    newPost: "New post",
    next: "Next",
    recents: "Recents",
    select: "Select",
    tapToAddMedia: "Tap Recents or Camera to add photos or videos",
    live: "Live",
    shareTo: "Share to",
    searchUsersPlaceholder: "Search users...",
    addNotePlaceholder: "Write a message...",
    sent: "Sent",
    copyLink: "Copy link",
    recentChats: "Recent",
    viewProfile: "View profile",
    sharePost: "Share post",
    moreOptions: "More options",
    allCaughtUp: "You're all caught up",
    allCaughtUpDesc: "You've seen all new posts",
    deleteCommentConfirm: "Delete this comment?",
  },
  ja: {
    home: "ホーム",
    explore: "発見",
    create: "作成",
    reels: "リール",
    profile: "プロフィール",
    messages: "メッセージ",
    notifications: "お知らせ",
    settings: "設定",
    login: "ログイン",
    register: "登録",
    forgotPassword: "パスワードを忘れた場合",
    createNewAccount: "新しいアカウントを作成",
    usernameOrEmail: "ユーザーネームまたはメール",
    email: "メールアドレス",
    verificationCode: "6桁の認証コード",
    sendCode: "コードを取得",
    fullName: "フルネーム",
    username: "ユーザーネーム",
    password: "パスワード",
    newPassword: "新しいパスワード（6文字以上）",
    resetPassword: "パスワードをリセット",
    backToLogin: "ログインに戻る",
    follow: "フォローする",
    following: "フォロー中",
    requested: "リクエスト済み",
    messageBtn: "メッセージ",
    posts: "投稿",
    followers: "フォロワー",
    followingCount: "フォロー中",
    saved: "保存済み",
    likes: "件のいいね",
    comments: "コメント",
    addComment: "コメントを追加...",
    postAction: "投稿",
    sendAction: "送信",
    deleteAction: "削除",
    editPost: "投稿を編集",
    saveChanges: "保存",
    cancel: "キャンセル",
    share: "シェア",
    story: "ストーリーズ",
    postTab: "投稿",
    pickFromLibrary: "ライブラリから選択",
    takePhoto: "写真を撮る",
    captionPlaceholder: "キャプションを入力...",
    locationPlaceholder: "場所を追加（任意）",
    searchPlaceholder: "ユーザーや#タグを検索...",
    messagePlaceholder: "メッセージを入力...",
    followRequests: "フォローリクエスト",
    confirm: "承認",
    reject: "削除",
    noPosts: "投稿はまだありません",
    noNotifications: "お知らせはありません",
    noMessages: "メッセージはありません",
    noResults: "一致する結果がありません",
    tabTop: "トップ",
    tabAccounts: "アカウント",
    tabReels: "Reels",
    tabTags: "タグ",
    tabAudio: "音源",
    tabPlaces: "場所",
    clearFilter: "解除",
    editProfile: "プロフィールを編集",
    changePhoto: "写真を変更",
    bio: "自己紹介",
    website: "ウェブサイト",
    privateAccount: "非公開アカウント",
    darkMode: "ダークモード",
    language: "言語",
    changePassword: "パスワードを変更",
    currentPassword: "現在のパスワード",
    deleteAccount: "アカウントを完全に削除",
    logout: "ログアウト",
    yourStory: "ストーリーズ",
    replyToStory: "メッセージを送信...",
    replySent: "返信を送信しました",
    deleteStory: "ストーリーズを削除",
    replyAction: "返信",
    replyingTo: "返信先",
    seenBy: "回視聴",
    viewersTitle: "閲覧者",
    noViewersYet: "まだ閲覧者はいません",
    reactionSent: "リアクションを送信しました",
    errorTitle: "エラー",
    successTitle: "完了",
    permissionTitle: "アクセス許可が必要です",
    cameraPermissionRequired: "写真を撮影するにはカメラへのアクセスを許可してください。",
    libraryPermissionRequired: "画像を選択するには写真ライブラリへのアクセスを許可してください。",
    loginFailed: "ログインに失敗しました。入力内容を確認してください。",
    registerFailed: "登録に失敗しました。入力内容を確認してください。",
    actionFailed: "処理に失敗しました。もう一度お試しください。",
    uploadFailed: "アップロードに失敗しました。通信環境を確認してください。",
    sendFailed: "送信に失敗しました。もう一度お試しください。",
    storyPublishFailed: "ストーリーズの公開に失敗しました。",
    postPublishFailed: "投稿の公開に失敗しました。",
    fillAllFields: "必須項目をすべて入力してください。",
    enterEmailFirst: "先にメールアドレスを入力してください。",
    passwordTooShort: "新しいパスワードは6文字以上で入力してください。",
    codeSent: "認証コードを送信しました",
    passwordResetSuccess: "パスワードをリセットしました。ログインしてください。",
    profileUpdated: "プロフィールを保存しました。",
    avatarUpdated: "プロフィール写真を更新しました。",
    passwordChanged: "パスワードを変更しました。",
    deleteAccountConfirm: "アカウントとすべてのデータが完全に削除されます。続行しますか？",
    deletePostConfirm: "この投稿を削除してもよろしいですか？",
    deleteStoryConfirm: "このストーリーズを削除してもよろしいですか？",
    unsendMessage: "送信を取り消す",
    unsendConfirm: "このメッセージの送信を取り消しますか？",
    sharedPost: "投稿をシェアしました",
    videoReel: "動画リール",
    watchVideo: "動画を再生",
    notifLike: "があなたの投稿に「いいね！」しました",
    notifComment: "があなたの投稿にコメントしました",
    notifReply: "があなたのコメントに返信しました",
    notifCommentLike: "があなたのコメントに「いいね！」しました",
    notifFollow: "があなたをフォローしました",
    notifStoryLike: "があなたのストーリーズに「いいね！」しました",
    notifMention: "が投稿であなたをメンションしました",
    notifDefault: "がアクションしました",
    newPost: "新規投稿",
    next: "次へ",
    recents: "最近",
    select: "選択",
    tapToAddMedia: "ライブラリまたはカメラから写真・動画を追加",
    live: "ライブ",
    shareTo: "シェア先",
    searchUsersPlaceholder: "ユーザーを検索...",
    addNotePlaceholder: "メッセージを追加...",
    sent: "送信済み",
    copyLink: "リンクをコピー",
    recentChats: "最近",
    viewProfile: "プロフィールを表示",
    sharePost: "投稿をシェア",
    moreOptions: "その他のオプション",
    allCaughtUp: "すべてチェックしました",
    allCaughtUpDesc: "最新の投稿をすべて確認しました",
    deleteCommentConfirm: "このコメントを削除しますか？",
  },
  ko: {
    home: "홈",
    explore: "탐색",
    create: "만들기",
    reels: "릴스",
    profile: "프로필",
    messages: "메시지",
    notifications: "알림",
    settings: "설정",
    login: "로그인",
    register: "가입하기",
    forgotPassword: "비밀번호를 잊으셨나요?",
    createNewAccount: "새 계정 만들기",
    usernameOrEmail: "사용자 이름 또는 이메일",
    email: "이메일",
    verificationCode: "6자리 인증 코드",
    sendCode: "코드 받기",
    fullName: "성명",
    username: "사용자 이름",
    password: "비밀번호",
    newPassword: "새 비밀번호 (최소 6자)",
    resetPassword: "비밀번호 재설정",
    backToLogin: "로그인으로 돌아가기",
    follow: "팔로우",
    following: "팔로잉",
    requested: "요청됨",
    messageBtn: "메시지",
    posts: "게시물",
    followers: "팔로워",
    followingCount: "팔로잉",
    saved: "저장됨",
    likes: "좋아요",
    comments: "댓글",
    addComment: "댓글 달기...",
    postAction: "게시",
    sendAction: "보내기",
    deleteAction: "삭제",
    editPost: "게시물 수정",
    saveChanges: "저장",
    cancel: "취소",
    share: "공유",
    story: "스토리",
    postTab: "게시물",
    pickFromLibrary: "앨범에서 선택",
    takePhoto: "사진 촬영",
    captionPlaceholder: "문구 입력...",
    locationPlaceholder: "위치 추가 (선택)",
    searchPlaceholder: "사용자 또는 #태그 검색...",
    messagePlaceholder: "메시지 입력...",
    followRequests: "팔로우 요청",
    confirm: "확인",
    reject: "삭제",
    noPosts: "게시물이 없습니다",
    noNotifications: "알림이 없습니다",
    noMessages: "메시지가 없습니다",
    noResults: "검색 결과가 없습니다",
    tabTop: "인기",
    tabAccounts: "계정",
    tabReels: "Reels",
    tabTags: "태그",
    tabAudio: "오디오",
    tabPlaces: "장소",
    clearFilter: "지우기",
    editProfile: "프로필 편집",
    changePhoto: "사진 변경",
    bio: "소개",
    website: "웹사이트",
    privateAccount: "비공개 계정",
    darkMode: "다크 모드",
    language: "언어",
    changePassword: "비밀번호 변경",
    currentPassword: "현재 비밀번호",
    deleteAccount: "계정 영구 삭제",
    logout: "로그아웃",
    yourStory: "내 스토리",
    replyToStory: "메시지 보내기...",
    replySent: "답장을 보냈습니다",
    deleteStory: "스토리 삭제",
    replyAction: "답글 달기",
    replyingTo: "답글 남기는 중",
    seenBy: "회 조회",
    viewersTitle: "조회한 사람",
    noViewersYet: "아직 조회한 사람이 없습니다",
    reactionSent: "반응을 보냈습니다",
    errorTitle: "오류",
    successTitle: "완료",
    permissionTitle: "권한 필요",
    cameraPermissionRequired: "사진을 촬영하려면 카메라 접근 권한이 필요합니다.",
    libraryPermissionRequired: "이미지를 선택하려면 사진 보관함 접근 권한이 필요합니다.",
    loginFailed: "로그인에 실패했습니다. 계정 정보를 확인해 주세요.",
    registerFailed: "가입에 실패했습니다. 입력 정보를 확인해 주세요.",
    actionFailed: "요청을 처리하지 못했습니다. 다시 시도해 주세요.",
    uploadFailed: "업로드에 실패했습니다. 네트워크를 확인 후 다시 시도해 주세요.",
    sendFailed: "전송에 실패했습니다. 다시 시도해 주세요.",
    storyPublishFailed: "스토리를 게시하지 못했습니다.",
    postPublishFailed: "게시물을 올리지 못했습니다.",
    fillAllFields: "필수 항목을 모두 입력해 주세요.",
    enterEmailFirst: "먼저 이메일 주소를 입력해 주세요.",
    passwordTooShort: "새 비밀번호는 6자 이상이어야 합니다.",
    codeSent: "인증 코드가 전송되었습니다",
    passwordResetSuccess: "비밀번호가 재설정되었습니다. 다시 로그인해 주세요.",
    profileUpdated: "프로필이 저장되었습니다.",
    avatarUpdated: "프로필 사진이 변경되었습니다.",
    passwordChanged: "비밀번호가 변경되었습니다.",
    deleteAccountConfirm: "계정과 모든 데이터가 영구적으로 삭제됩니다. 계속하시겠습니까?",
    deletePostConfirm: "이 게시물을 삭제하시겠습니까?",
    deleteStoryConfirm: "이 스토리를 삭제하시겠습니까?",
    unsendMessage: "메시지 전송 취소",
    unsendConfirm: "이 메시지의 전송을 취소하시겠습니까?",
    sharedPost: "게시물을 공유했습니다",
    videoReel: "동영상 릴스",
    watchVideo: "동영상 재생",
    notifLike: "님이 회원님의 게시물을 좋아합니다",
    notifComment: "님이 회원님의 게시물에 댓글을 남겼습니다",
    notifReply: "님이 회원님의 댓글에 답글을 남겼습니다",
    notifCommentLike: "님이 회원님의 댓글을 좋아합니다",
    notifFollow: "님이 회원님을 팔로우하기 시작했습니다",
    notifStoryLike: "님이 회원님의 스토리를 좋아합니다",
    notifMention: "님이 게시물에서 회원님을 언급했습니다",
    notifDefault: "님이 회원님과 소통했습니다",
    newPost: "새 게시물",
    next: "다음",
    recents: "최근 항목",
    select: "선택",
    tapToAddMedia: "최근 항목 또는 카메라를 눌러 미디어 추가",
    live: "라이브",
    shareTo: "공유 대상",
    searchUsersPlaceholder: "사용자 검색...",
    addNotePlaceholder: "메시지 작성...",
    sent: "전송됨",
    copyLink: "링크 복사",
    recentChats: "최근",
    viewProfile: "프로필 보기",
    sharePost: "게시물 공유",
    moreOptions: "옵션 더보기",
    allCaughtUp: "모두 확인했습니다",
    allCaughtUpDesc: "새로운 게시물을 모두 확인했습니다",
    deleteCommentConfirm: "이 댓글을 삭제하시겠습니까?",
  },
};

export const MOBILE_LOCALE_LIST: Array<{ code: MobileLocale; label: string }> = [
  { code: "zh-CN", label: "中文(简体)" },
  { code: "zh-TW", label: "中文(繁體)" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
];

export function formatRelativeTime(isoDate: string | null | undefined, locale: MobileLocale): string {
  if (!isoDate) return "";
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));

  if (diffSec < 60) {
    switch (locale) {
      case "zh-CN":
        return "刚刚";
      case "zh-TW":
        return "剛剛";
      case "ja":
        return "たった今";
      case "ko":
        return "방금";
      default:
        return "now";
    }
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    switch (locale) {
      case "zh-CN":
        return `${diffMin}分钟前`;
      case "zh-TW":
        return `${diffMin}分鐘前`;
      case "ja":
        return `${diffMin}分前`;
      case "ko":
        return `${diffMin}분 전`;
      default:
        return `${diffMin}m`;
    }
  }

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    switch (locale) {
      case "zh-CN":
        return `${diffHr}小时前`;
      case "zh-TW":
        return `${diffHr}小時前`;
      case "ja":
        return `${diffHr}時間前`;
      case "ko":
        return `${diffHr}시간 전`;
      default:
        return `${diffHr}h`;
    }
  }

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) {
    switch (locale) {
      case "zh-CN":
        return `${diffDay}天前`;
      case "zh-TW":
        return `${diffDay}天前`;
      case "ja":
        return `${diffDay}日前`;
      case "ko":
        return `${diffDay}일 전`;
      default:
        return `${diffDay}d`;
    }
  }

  const diffWeek = Math.floor(diffDay / 7);
  switch (locale) {
    case "zh-CN":
      return `${diffWeek}周前`;
    case "zh-TW":
      return `${diffWeek}週前`;
    case "ja":
      return `${diffWeek}週間前`;
    case "ko":
      return `${diffWeek}주 전`;
    default:
      return `${diffWeek}w`;
  }
}
