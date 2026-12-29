import React from "react";
import Svg, {
  Path,
  Circle,
  Rect,
  Line,
  Polygon,
  Defs,
  LinearGradient,
  Stop,
} from "react-native-svg";

interface IconProps {
  size?: number;
  color?: string;
  active?: boolean;
}

export function InstagramLogoIcon({ size = 60 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="folioGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#9B6BFF" />
          <Stop offset="50%" stopColor="#FF5E9C" />
          <Stop offset="100%" stopColor="#FFC86B" />
        </LinearGradient>
      </Defs>
      <Rect
        x="8"
        y="8"
        width="34"
        height="34"
        rx="9"
        stroke="url(#folioGrad)"
        strokeWidth="5.2"
      />
      <Rect
        x="22"
        y="22"
        width="34"
        height="34"
        rx="9"
        stroke="url(#folioGrad)"
        strokeWidth="5.2"
      />
    </Svg>
  );
}

export function InstagramWordmark({
  color = "#0c1014",
  height = 28,
}: {
  color?: string;
  height?: number;
}) {
  const width = Math.round((height * 280) / 110);
  return (
    <Svg width={width} height={height} viewBox="0 0 280 110" fill="none">
      <Path
        d="M14 30 C24 14, 52 12, 82 18 C92 20, 96 16, 98 12"
        stroke={color}
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M52 19 C47 44, 42 74, 34 94 C31 100, 24 102, 18 98"
        stroke={color}
        strokeWidth="8.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M27 56 C44 54, 62 52, 76 54"
        stroke={color}
        strokeWidth="7.8"
        strokeLinecap="round"
      />
      <Path
        d="M122 50 C110 42, 92 48, 86 64 C80 80, 90 94, 105 92 C120 90, 129 74, 125 58 C122 46, 110 48, 114 58 C119 69, 136 68, 152 50 C168 32, 174 14, 165 11 C156 8, 149 28, 146 58 C144 79, 148 93, 159 92 C170 91, 181 74, 189 54 C185 74, 184 92, 195 92 C204 92, 212 82, 218 70"
        stroke={color}
        strokeWidth="8.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="195" cy="30" r="5.5" fill={color} />
      <Path
        d="M254 54 C244 43, 226 48, 220 64 C214 80, 224 94, 239 92 C254 90, 263 74, 258 58 C254 47, 244 50, 249 60 C253 68, 263 68, 270 60"
        stroke={color}
        strokeWidth="8.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HomeIcon({ size = 24, color = "#0c1014", active = false }: IconProps) {
  if (active) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
        <Path d="M22 23h-6.001a1 1 0 0 1-1-1v-5.455a2.997 2.997 0 1 0-5.993 0V22a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V11.543a1.002 1.002 0 0 1 .31-.724l10-9.543a1.001 1.001 0 0 1 1.38 0l10 9.543a1.002 1.002 0 0 1 .31.724V22a1 1 0 0 1-1 1Z" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.005 16.545a2.997 2.997 0 0 1 2.997-2.997A2.997 2.997 0 0 1 15 16.545V22h7V11.543L12 2 2 11.543V22h7.005Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ReelsIcon({ size = 24, color = "#0c1014", active = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="2.5"
        y="2.5"
        width="19"
        height="19"
        rx="5"
        fill={active ? color : "none"}
        stroke={color}
        strokeWidth="2"
      />
      <Line x1="2.5" y1="8.2" x2="21.5" y2="8.2" stroke={active ? "#ffffff" : color} strokeWidth="1.8" />
      <Line x1="8.5" y1="2.5" x2="10.8" y2="8.2" stroke={active ? "#ffffff" : color} strokeWidth="1.8" />
      <Line x1="15.2" y1="2.5" x2="17.5" y2="8.2" stroke={active ? "#ffffff" : color} strokeWidth="1.8" />
      <Polygon
        points="10,11.6 10,17.8 15.6,14.7"
        fill={active ? "#ffffff" : color}
      />
    </Svg>
  );
}

export function MessengerIcon({ size = 24, color = "#0c1014", active = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22 3 9.218 10.083M11.698 20.334 22 3.001 2 3.001 9.218 10.084 11.698 20.334Z"
        fill={active ? color : "none"}
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SearchIcon({ size = 24, color = "#0c1014", active = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="10.5"
        cy="10.5"
        r="7.5"
        stroke={color}
        strokeWidth={active ? "2.8" : "2"}
      />
      <Line
        x1="16.2"
        y1="16.2"
        x2="21.5"
        y2="21.5"
        stroke={color}
        strokeWidth={active ? "2.8" : "2"}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function CreateIcon({ size = 24, color = "#0c1014" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="12" y1="4" x2="12" y2="20" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="4" y1="12" x2="20" y2="12" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

export function PlusIcon({ size = 14, color = "#ffffff" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="12" y1="5" x2="12" y2="19" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <Line x1="5" y1="12" x2="19" y2="12" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </Svg>
  );
}

export function HeartIcon({
  size = 24,
  color = "#0c1014",
  active = false,
  red = false,
}: IconProps & { red?: boolean }) {
  const fill = active || red ? "#FF3040" : "none";
  const stroke = active || red ? "#FF3040" : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M16.792 3.904A4.989 4.989 0 0 1 21.5 9.122c0 3.072-2.652 4.959-5.197 7.222-2.512 2.243-3.865 3.469-4.303 3.752-.477-.309-2.143-1.823-4.303-3.752C5.141 14.072 2.5 12.167 2.5 9.122a4.989 4.989 0 0 1 4.708-5.218 4.21 4.21 0 0 1 3.675 1.941c.84 1.175.98 1.763 1.12 1.763s.278-.588 1.11-1.766a4.17 4.17 0 0 1 3.679-1.938Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CommentIcon({ size = 24, color = "#0c1014" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20.656 17.008a9.993 9.993 0 1 0-3.59 3.615L22 22Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShareIcon({ size = 24, color = "#0c1014" }: IconProps) {
  return <MessengerIcon size={size} color={color} />;
}

export function BookmarkIcon({ size = 24, color = "#0c1014", active = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polygon
        points="20 21 12 13.44 4 21 4 3 20 3 20 21"
        fill={active ? color : "none"}
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EllipsisIcon({ size = 20, color = "#0c1014" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Circle cx="6" cy="12" r="1.8" />
      <Circle cx="12" cy="12" r="1.8" />
      <Circle cx="18" cy="12" r="1.8" />
    </Svg>
  );
}

export function VerifiedBadgeIcon({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="10.5" fill="#0095F6" />
      <Path
        d="M7.5 12.2 10.6 15.3 16.8 9"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EyeIcon({
  size = 20,
  color = "#737373",
  off = false,
}: IconProps & { off?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth="1.9" />
      {off ? (
        <Line x1="3" y1="3" x2="21" y2="21" stroke={color} strokeWidth="2" strokeLinecap="round" />
      ) : null}
    </Svg>
  );
}

export function BackChevronIcon({ size = 24, color = "#0c1014" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5 8 12l7 7"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 14, color = "#737373" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 9l6 6 6-6"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function VolumeIcon({
  size = 16,
  color = "#ffffff",
  muted = false,
}: IconProps & { muted?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill={color} />
      {muted ? (
        <>
          <Line x1="22" y1="9" x2="16" y2="15" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <Line x1="16" y1="9" x2="22" y2="15" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : (
        <Path
          d="M15.5 8.5a5 5 0 0 1 0 7M18.8 5.5a9 9 0 0 1 0 13"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}

export function PlayIcon({ size = 28, color = "#ffffff" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Polygon points="6 4 20 12 6 20 6 4" />
    </Svg>
  );
}
