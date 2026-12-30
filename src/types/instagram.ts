export interface UserSettingsData {
  pushLikes?: boolean;
  pushComments?: boolean;
  pushFollows?: boolean;
  pushMessages?: boolean;
  pushLiveAndReels?: boolean;
  emailFeedback?: boolean;
  emailReminders?: boolean;
  emailProduct?: boolean;
  emailNews?: boolean;
  allowMessagesFrom?: "everyone" | "followers" | "none";
  allowStoryRepliesFrom?: "everyone" | "followers" | "none";
  allowTagsFrom?: "everyone" | "following" | "none";
  allowMentionsFrom?: "everyone" | "following" | "none";
  allowCommentsFrom?: "everyone" | "following" | "followers" | "none";
  allowStorySharing?: boolean;
  allowPostResharing?: boolean;
  hideOffensiveComments?: boolean;
  customHiddenWords?: string;
  sensitiveContentLevel?: "more" | "standard" | "less";
  saveStoryToArchive?: boolean;
  saveLiveToArchive?: boolean;
  allowDownloads?: boolean;
  alwaysShowCaptions?: boolean;
  reduceMotion?: boolean;
  accountType?: "personal" | "creator" | "business";
  hiddenStoryUserIds?: string[];
  shareLocation?: boolean;
  restrictedUserIds?: string[];
  mutedUsers?: Record<string, { posts?: boolean; stories?: boolean }>;
  advancedCommentFiltering?: boolean;
  hideOffensiveMessageRequests?: boolean;
  hideCustomWordsComments?: boolean;
  hideCustomWordsMessages?: boolean;
  browserLinkHistory?: boolean;
  creatorSubscriptionAlerts?: boolean;
  dailyTimeLimitMin?: number;
  sleepModeEnabled?: boolean;
  personalizedAds?: boolean;
  offMetaActivity?: boolean;
  supportTickets?: Array<{ id: string; text: string; createdAt: string; status: string }>;
  helpRating?: number;
  lastDataExportAt?: string;
  qrTheme?: number;
  pinnedPostIds?: string[];
  lastActiveAt?: string;
  activeNote?: {
    text: string;
    audience: "mutual_followers" | "close_friends";
    createdAt: string;
    expiresAt: string;
  } | null;
  acceptedConversationIds?: string[];
  hiddenConversationIds?: string[];
  [key: string]: unknown;
}

export interface UserNoteDTO {
  user: UserSummary;
  text: string;
  audience: "mutual_followers" | "close_friends";
  createdAt: string;
  expiresAt: string;
}

export interface UserSummary {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  isVerified: boolean;
  isFollowing?: boolean;
  hasActiveStory?: boolean;
  hasUnreadStory?: boolean;
  isOnline?: boolean;
  lastActiveAt?: string | null;
  bio?: string | null;
  website?: string | null;
  isPrivate?: boolean;
  themePreference?: string;
  languagePreference?: string;
  showThreadsBadge?: boolean;
  isAiProfile?: boolean;
  showAccountSuggestions?: boolean;
  hideLikeAndShareCounts?: boolean;
  settingsJson?: UserSettingsData | null;
}

export interface PostMediaDTO {
  id: string;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mediaType: "IMAGE" | "VIDEO";
  filterCss: string | null;
  altText: string | null;
  width: number;
  height: number;
  durationSec: number | null;
  orderIndex: number;
}

export interface CommentDTO {
  id: string;
  postId: string;
  parentId: string | null;
  content: string;
  isPinned?: boolean;
  createdAt: string;
  author: UserSummary;
  likeCount: number;
  isLiked: boolean;
  replyCount: number;
  replies?: CommentDTO[];
}

export interface HighlightItemDTO {
  id: string;
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  caption: string | null;
  orderIndex: number;
  createdAt: string;
}

export interface HighlightDTO {
  id: string;
  userId: string;
  title: string;
  coverUrl: string;
  createdAt: string;
  items: HighlightItemDTO[];
}

export interface PostDTO {
  id: string;
  type: "POST" | "CAROUSEL" | "REEL";
  status?: "PUBLISHED" | "DRAFT" | "SCHEDULED";
  scheduledAt?: string | null;
  caption: string | null;
  location: string | null;
  aspectRatio: string;
  audioName: string | null;
  reelOverlay?: {
    subtitleText: string;
    subtitleStyle: "classic" | "highlight" | "outline";
    audioTrackId?: string;
  } | null;
  hideLikeCount: boolean;
  disableComments: boolean;
  createdAt: string;
  author: UserSummary;
  media: PostMediaDTO[];
  likeCount: number;
  commentCount: number;
  repostCount?: number;
  shareCount?: number;
  viewCount?: number;
  isPinned?: boolean;
  isReposted?: boolean;
  taggedUsers?: Array<{
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    x: number | null;
    y: number | null;
  }>;
  collaborators?: Array<{
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    isVerified: boolean;
  }>;
  isLiked: boolean;
  isBookmarked: boolean;
  previewComments: CommentDTO[];
  likedByPreview?: string[];
  likedByAvatars?: string[];
  rankingMeta?: {
    score: number;
    reasons: string[];
    breakdown?: Record<string, number>;
  };
}

export interface StoryOverlayData {
  texts: Array<{
    id: string;
    text: string;
    x: number;
    y: number;
    color: string;
    style: "modern" | "serif" | "mono" | "neon";
    hasBg: boolean;
  }>;
  stickers: Array<{
    id: string;
    kind: "emoji" | "poll" | "question" | "location" | "time" | "mention" | "music";
    x: number;
    y: number;
    primary: string;
    secondary?: string;
    tertiary?: string;
  }>;
  strokes: Array<{
    points: Array<{ x: number; y: number }>;
    color: string;
    size: number;
    neon: boolean;
  }>;
  filterCss?: string;
}

export interface StoryPollSummary {
  countA: number;
  countB: number;
  myVote: "A" | "B" | null;
}

export interface StoryQuestionAnswer {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  text: string;
  createdAt: string;
}

export interface StoryInteractionsSummary {
  polls: Record<string, StoryPollSummary>;
  questions: Record<
    string,
    {
      answerCount: number;
      myAnswer: string | null;
      answers?: StoryQuestionAnswer[];
    }
  >;
}

export interface StoryItemDTO {
  id: string;
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  caption: string | null;
  bgGradient: string | null;
  overlays?: StoryOverlayData | null;
  interactions?: StoryInteractionsSummary | null;
  createdAt: string;
  expiresAt: string;
  isViewed: boolean;
  isLiked: boolean;
  viewCount: number;
}

export interface StoryGroupDTO {
  user: UserSummary;
  hasUnread: boolean;
  stories: StoryItemDTO[];
}

export interface NotificationDTO {
  id: string;
  type: "LIKE" | "COMMENT" | "REPLY" | "COMMENT_LIKE" | "FOLLOW" | "STORY_LIKE" | "MENTION";
  isRead: boolean;
  createdAt: string;
  actor: UserSummary;
  post?: {
    id: string;
    thumbnailUrl: string;
  } | null;
  comment?: {
    id: string;
    content: string;
  } | null;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  content: string | null;
  mediaUrl: string | null;
  messageType: "TEXT" | "IMAGE" | "STICKER" | "POST_SHARE" | "STORY_REPLY" | "HEART";
  isLiked: boolean;
  reactions?: Record<string, string>;
  replyTo?: {
    id: string;
    senderUsername: string;
    content: string | null;
    messageType: string;
  } | null;
  createdAt: string;
  sender: UserSummary;
  sharedPost?: {
    id: string;
    caption: string | null;
    authorUsername: string;
    authorAvatar: string;
    thumbnailUrl: string;
  } | null;
}

export interface ConversationDTO {
  id: string;
  isGroup: boolean;
  title: string | null;
  updatedAt: string;
  otherUsers: UserSummary[];
  lastMessage: MessageDTO | null;
  unreadCount: number;
  peerLastReadAt?: string | null;
  folder?: "primary" | "request" | "hidden_request";
}
