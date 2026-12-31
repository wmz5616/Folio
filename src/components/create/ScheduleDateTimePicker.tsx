"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

interface ScheduleDateTimePickerProps {
  value: string; // "YYYY-MM-DDTHH:mm"
  onChange: (nextValue: string) => void;
  locale: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatLocalDateTimeValue(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

function parseLocalDateTimeValue(val: string): Date {
  if (val) {
    const dt = new Date(val);
    if (Number.isFinite(dt.getTime())) return dt;
  }
  return new Date(Date.now() + 10 * 60_000);
}

const WEEKDAYS: Record<string, string[]> = {
  zh: ["一", "二", "三", "四", "五", "六", "日"],
  ja: ["月", "火", "水", "木", "金", "土", "日"],
  ko: ["월", "화", "수", "목", "금", "토", "일"],
  en: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"],
};

export function ScheduleDateTimePicker({
  value,
  onChange,
  locale,
}: ScheduleDateTimePickerProps) {
  const isZhTW = locale === "zh-TW";
  const isZh = locale.startsWith("zh");
  const isJa = locale === "ja";
  const isKo = locale === "ko";

  const selectedDate = useMemo(() => parseLocalDateTimeValue(value), [value]);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => selectedDate.getMonth());

  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewYear(selectedDate.getFullYear());
    setViewMonth(selectedDate.getMonth());
  }, [selectedDate]);

  // Auto-scroll selected hour & minute into center when opened
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const hEl = hourListRef.current?.querySelector<HTMLElement>(
        `[data-hour="${selectedDate.getHours()}"]`
      );
      hEl?.scrollIntoView({ block: "center" });
      const mEl = minuteListRef.current?.querySelector<HTMLElement>(
        `[data-minute="${selectedDate.getMinutes()}"]`
      );
      mEl?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, selectedDate]);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const maxDate = new Date(now.getTime() + 75 * 24 * 60 * 60 * 1000);
  const maxDayEnd = new Date(
    maxDate.getFullYear(),
    maxDate.getMonth(),
    maxDate.getDate(),
    23,
    59
  );

  const weekdays = isZh
    ? WEEKDAYS.zh
    : isJa
    ? WEEKDAYS.ja
    : isKo
    ? WEEKDAYS.ko
    : WEEKDAYS.en;

  // Build Monday-first calendar cells for viewYear/viewMonth
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ date: Date; inMonth: boolean }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({
        date: new Date(viewYear, viewMonth, -i),
        inMonth: false,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        date: new Date(viewYear, viewMonth, d),
        inMonth: true,
      });
    }
    while (cells.length < 42) {
      const nextDay = cells.length - startOffset - daysInMonth + 1;
      cells.push({
        date: new Date(viewYear, viewMonth + 1, nextDay),
        inMonth: false,
      });
    }
    // Trim trailing week if all next month
    if (cells.slice(35).every((c) => !c.inMonth)) {
      return cells.slice(0, 35);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const applyDateParts = (
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number
  ) => {
    let next = new Date(year, month, day, hour, minute, 0, 0);
    const minAllowed = new Date(Date.now() + 60_000);
    if (next.getTime() < minAllowed.getTime()) {
      next = minAllowed;
    }
    if (next.getTime() > maxDayEnd.getTime()) {
      next = maxDayEnd;
    }
    onChange(formatLocalDateTimeValue(next));
  };

  const quickPresets = useMemo(() => {
    const base = new Date();
    const plus10m = new Date(base.getTime() + 10 * 60_000);
    const plus1h = new Date(base.getTime() + 60 * 60_000);
    const tonight = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      20,
      0,
      0,
      0
    );
    if (tonight.getTime() <= base.getTime() + 5 * 60_000) {
      tonight.setDate(tonight.getDate() + 1);
    }
    const tomorrowMorning = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + 1,
      9,
      0,
      0,
      0
    );

    return [
      {
        id: "10m",
        label: isZhTW ? "10 分鐘後" : isZh ? "10分钟后" : isJa ? "10分後" : isKo ? "10분 후" : "+10 min",
        date: plus10m,
      },
      {
        id: "1h",
        label: isZhTW ? "1 小時後" : isZh ? "1小时后" : isJa ? "1時間後" : isKo ? "1시간 후" : "+1 hour",
        date: plus1h,
      },
      {
        id: "20h",
        label: isZhTW
          ? tonight.getDate() === base.getDate()
            ? "今晚 20:00"
            : "明晚 20:00"
          : isZh
          ? tonight.getDate() === base.getDate()
            ? "今晚 20:00"
            : "明晚 20:00"
          : isJa
          ? "20:00"
          : isKo
          ? "오후 8:00"
          : "8:00 PM",
        date: tonight,
      },
      {
        id: "tmr",
        label: isZhTW ? "明早 09:00" : isZh ? "明早 09:00" : isJa ? "明日 09:00" : isKo ? "내일 09:00" : "Tomorrow 9:00",
        date: tomorrowMorning,
      },
    ];
  }, [isZh, isZhTW, isJa, isKo]);

  const monthTitle = isZh
    ? `${viewYear}年${viewMonth + 1}月`
    : isJa
    ? `${viewYear}年${viewMonth + 1}月`
    : isKo
    ? `${viewYear}년 ${viewMonth + 1}월`
    : new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
      });

  const formattedDisplayDate = useMemo(() => {
    const m = selectedDate.getMonth() + 1;
    const d = selectedDate.getDate();
    const hh = pad2(selectedDate.getHours());
    const mm = pad2(selectedDate.getMinutes());
    if (isZh) {
      return `${selectedDate.getFullYear()}年${m}月${d}日 ${hh}:${mm}`;
    }
    if (isJa) {
      return `${selectedDate.getFullYear()}年${m}月${d}日 ${hh}:${mm}`;
    }
    if (isKo) {
      return `${selectedDate.getFullYear()}년 ${m}월 ${d}일 ${hh}:${mm}`;
    }
    return `${selectedDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })} · ${hh}:${mm}`;
  }, [selectedDate, isZh, isJa, isKo]);

  const isSelectedToday = isSameDay(selectedDate, now);
  const canGoPrevMonth =
    viewYear > now.getFullYear() ||
    (viewYear === now.getFullYear() && viewMonth > now.getMonth());
  const canGoNextMonth =
    viewYear < maxDate.getFullYear() ||
    (viewYear === maxDate.getFullYear() && viewMonth < maxDate.getMonth());

  return (
    <div className="space-y-2.5">
      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1.5">
        {quickPresets.map((preset) => {
          const presetVal = formatLocalDateTimeValue(preset.date);
          const active = value === presetVal;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(presetVal)}
              className={`h-[28px] px-2.5 rounded-full text-[12px] font-medium transition-all ${
                active
                  ? "bg-[#0095F6] text-white shadow-sm"
                  : "bg-[var(--ig-secondary-bg)] text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Selected Date & Time Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full h-[42px] px-3.5 rounded-[12px] border flex items-center justify-between gap-2 text-left transition-colors ${
          open
            ? "border-[#0095F6] bg-[#0095F6]/5"
            : "border-[var(--ig-separator)] bg-[var(--ig-secondary-bg)] hover:bg-[var(--ig-hover-bg)]"
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[#0095F6] shrink-0"
          >
            <rect x="3" y="4" width="18" height="18" rx="3" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          <span className="text-[13.5px] font-semibold text-[var(--ig-primary-text)] truncate">
            {formattedDisplayDate}
          </span>
        </span>
        <span className="text-[12px] font-semibold text-[#0095F6] shrink-0">
          {open
            ? isZhTW
              ? "收起"
              : isZh
              ? "收起"
              : "Hide"
            : isZhTW
            ? "自訂"
            : isZh
            ? "自定义"
            : isJa
            ? "変更"
            : isKo
            ? "변경"
            : "Edit"}
        </span>
      </button>

      {/* Inline Custom Calendar + Time Picker Panel */}
      {open && (
        <div className="rounded-[14px] border border-[var(--ig-separator)] bg-[var(--ig-primary-bg)] p-3 shadow-[0_8px_28px_rgba(0,0,0,0.12)] space-y-3">
          {/* Calendar Header */}
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-bold text-[var(--ig-primary-text)]">
              {monthTitle}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canGoPrevMonth}
                onClick={() => {
                  if (viewMonth === 0) {
                    setViewYear((y) => y - 1);
                    setViewMonth(11);
                  } else {
                    setViewMonth((m) => m - 1);
                  }
                }}
                aria-label="Previous month"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--ig-hover-bg)] text-[var(--ig-primary-text)] disabled:opacity-25 transition-colors"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                disabled={!canGoNextMonth}
                onClick={() => {
                  if (viewMonth === 11) {
                    setViewYear((y) => y + 1);
                    setViewMonth(0);
                  } else {
                    setViewMonth((m) => m + 1);
                  }
                }}
                aria-label="Next month"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--ig-hover-bg)] text-[var(--ig-primary-text)] disabled:opacity-25 transition-colors"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 text-center">
            {weekdays.map((wd) => (
              <span
                key={wd}
                className="text-[11px] font-medium text-[var(--ig-secondary-text)] py-1"
              >
                {wd}
              </span>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {calendarDays.map((cell, idx) => {
              const disabled =
                cell.date.getTime() < todayStart.getTime() ||
                cell.date.getTime() > maxDayEnd.getTime();
              const selected = isSameDay(cell.date, selectedDate);
              const isToday = isSameDay(cell.date, now);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    applyDateParts(
                      cell.date.getFullYear(),
                      cell.date.getMonth(),
                      cell.date.getDate(),
                      selectedDate.getHours(),
                      selectedDate.getMinutes()
                    )
                  }
                  className={`mx-auto w-8 h-8 rounded-full text-[12.5px] flex items-center justify-center transition-all ${
                    selected
                      ? "bg-[#0095F6] text-white font-bold shadow-sm"
                      : disabled
                      ? "text-[var(--ig-secondary-text)]/30 cursor-not-allowed"
                      : !cell.inMonth
                      ? "text-[var(--ig-secondary-text)]/60 hover:bg-[var(--ig-hover-bg)]"
                      : isToday
                      ? "font-bold text-[#0095F6] ring-1 ring-[#0095F6]/50 hover:bg-[#0095F6]/10"
                      : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                  }`}
                >
                  {cell.date.getDate()}
                </button>
              );
            })}
          </div>

          {/* Divider + Time Picker Columns */}
          <div className="pt-2.5 border-t border-[var(--ig-separator)]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-[var(--ig-secondary-text)]">
                {isZhTW ? "選擇時間" : isZh ? "选择时间" : isJa ? "時刻を選択" : isKo ? "시간 선택" : "Select time"}
              </span>
              <span className="text-[12.5px] font-bold text-[#0095F6] tabular-nums">
                {pad2(selectedDate.getHours())}:{pad2(selectedDate.getMinutes())}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Hour column */}
              <div className="rounded-[10px] bg-[var(--ig-secondary-bg)] p-1">
                <div className="text-[10.5px] font-medium text-[var(--ig-secondary-text)] text-center py-0.5">
                  {isZh ? "时" : isJa ? "時" : isKo ? "시" : "Hour"}
                </div>
                <div
                  ref={hourListRef}
                  className="h-[116px] overflow-y-auto space-y-0.5 px-0.5 scrollbar-thin"
                >
                  {Array.from({ length: 24 }, (_, h) => {
                    const pastHour = isSelectedToday && h < now.getHours();
                    const active = selectedDate.getHours() === h;
                    return (
                      <button
                        key={h}
                        type="button"
                        data-hour={h}
                        disabled={pastHour}
                        onClick={() =>
                          applyDateParts(
                            selectedDate.getFullYear(),
                            selectedDate.getMonth(),
                            selectedDate.getDate(),
                            h,
                            selectedDate.getMinutes()
                          )
                        }
                        className={`w-full h-[28px] rounded-[7px] text-[13px] tabular-nums transition-colors ${
                          active
                            ? "bg-[#0095F6] text-white font-semibold"
                            : pastHour
                            ? "text-[var(--ig-secondary-text)]/30 cursor-not-allowed"
                            : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                        }`}
                      >
                        {pad2(h)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Minute column */}
              <div className="rounded-[10px] bg-[var(--ig-secondary-bg)] p-1">
                <div className="text-[10.5px] font-medium text-[var(--ig-secondary-text)] text-center py-0.5">
                  {isZh ? "分" : isJa ? "分" : isKo ? "분" : "Min"}
                </div>
                <div
                  ref={minuteListRef}
                  className="h-[116px] overflow-y-auto space-y-0.5 px-0.5 scrollbar-thin"
                >
                  {Array.from({ length: 60 }, (_, m) => {
                    const pastMinute =
                      isSelectedToday &&
                      selectedDate.getHours() === now.getHours() &&
                      m <= now.getMinutes();
                    const active = selectedDate.getMinutes() === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        data-minute={m}
                        disabled={pastMinute}
                        onClick={() =>
                          applyDateParts(
                            selectedDate.getFullYear(),
                            selectedDate.getMonth(),
                            selectedDate.getDate(),
                            selectedDate.getHours(),
                            m
                          )
                        }
                        className={`w-full h-[28px] rounded-[7px] text-[13px] tabular-nums transition-colors ${
                          active
                            ? "bg-[#0095F6] text-white font-semibold"
                            : pastMinute
                            ? "text-[var(--ig-secondary-text)]/30 cursor-not-allowed"
                            : "text-[var(--ig-primary-text)] hover:bg-[var(--ig-hover-bg)]"
                        }`}
                      >
                        {pad2(m)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Done Footer */}
          <div className="flex items-center justify-end pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-[32px] px-4 rounded-[9px] bg-[#0095F6] hover:bg-[#1877F2] text-white text-[12.5px] font-semibold active:scale-95 transition-all"
            >
              {isZhTW ? "確定" : isZh ? "确定" : isJa ? "完了" : isKo ? "완료" : "Done"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
