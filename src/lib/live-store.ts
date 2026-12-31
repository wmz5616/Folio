export interface LiveComment {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string;
  text: string;
  createdAt: string;
}

export interface LiveRoom {
  id: string;
  host: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string;
    isVerified: boolean;
  };
  title: string;
  audience: "public" | "followers" | "close_friends" | "practice";
  startedAt: string;
  viewerIds: Set<string>;
  comments: LiveComment[];
  likeCount: number;
  status: "LIVE" | "ENDED";
}

const g = globalThis as unknown as {
  __folioLiveRooms?: Map<string, LiveRoom>;
};

export function getLiveRoomsMap(): Map<string, LiveRoom> {
  if (!g.__folioLiveRooms) {
    g.__folioLiveRooms = new Map<string, LiveRoom>();
  }
  return g.__folioLiveRooms;
}

export function serializeLiveRoom(room: LiveRoom) {
  return {
    id: room.id,
    host: room.host,
    title: room.title,
    audience: room.audience,
    startedAt: room.startedAt,
    viewerCount: room.viewerIds.size,
    likeCount: room.likeCount,
    comments: room.comments.slice(-40),
    status: room.status,
  };
}
