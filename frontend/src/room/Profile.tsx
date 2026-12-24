import { useEffect, useState } from "react";
import { Clock3, Trophy } from "lucide-react";
import { Dialog } from "../components/ui/dialog";
import {
  leaderboard,
  type Ranking,
  practiceStats,
  type PracticeStats,
  type User,
} from "../auth";

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60)
    return (
      Math.floor(minutes / 60) +
      " 小时" +
      (minutes % 60 ? " " + (minutes % 60) + " 分" : "")
    );
  return minutes ? minutes + " 分钟" : seconds + " 秒";
}

function Heatmap({ stats }: { stats: PracticeStats }) {
  const [selected, select] = useState<string>();
  const end = new Date(stats.today + "T00:00:00Z");
  const offset = (end.getUTCDay() + 6) % 7;
  const dates = Array.from({ length: 91 }, (_, i) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() - offset - 84 + i);
    return date.toISOString().slice(0, 10);
  });
  const day = selected ?? stats.today;
  const values = stats.days;
  const count = dates.filter((date) => values[date] > 0).length;
  return (
    <section className="heatmap" aria-label="练习热力图">
      <h3>
        近 13 周 <span>练习了 {count} 天</span>
      </h3>
      <div className="heat-grid">
        {["一", "二", "三", "四", "五", "六", "日"].map((label, i) => (
          <span key={label} style={{ gridRow: i + 2, gridColumn: 1 }}>
            {i % 2 ? "" : label}
          </span>
        ))}
        {dates.map((date, i) => {
          const value = values[date] ?? 0;
          const level =
            value >= 3600
              ? 4
              : value >= 1800
                ? 3
                : value >= 600
                  ? 2
                  : value > 0
                    ? 1
                    : 0;
          const month = Number(date.slice(5, 7));
          const column = Math.floor(i / 7) + 2;
          const row = (i % 7) + 2;
          return [
            i % 7 === 0 && (i === 0 || Number(date.slice(8)) <= 7) && (
              <span key={"m" + date} style={{ gridRow: 1, gridColumn: column }}>
                {month}月
              </span>
            ),
            date <= stats.today && (
              <button
                key={date}
                data-level={level}
                aria-pressed={date === day}
                aria-label={date + " " + duration(value)}
                style={{ gridRow: row, gridColumn: column }}
                onFocus={() => select(date)}
                onClick={() => select(date)}
                onMouseEnter={() => select(date)}
              />
            ),
          ];
        })}
      </div>
      <div className="heat-key">
        <span>
          {day === stats.today
            ? "今天"
            : day.slice(5).replace("-", "月") + "日"}{" "}
          · {duration(values[day] ?? 0)}
        </span>
        少{" "}
        {[0, 1, 2, 3, 4].map((level) => (
          <i key={level} data-level={level} />
        ))}{" "}
        多
      </div>
    </section>
  );
}

export function Profile({
  user,
  close,
  flush,
}: {
  user: User;
  close: () => void;
  flush: () => Promise<void>;
}) {
  const [stats, setStats] = useState<PracticeStats>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        await flush();
        const data = await practiceStats(user.id);
        if (!cancelled) {
          setStats(data);
          setError("");
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [flush, user.id]);
  return (
    <Dialog
      open
      onOpenChange={close}
      title="个人信息"
      description={user.username}
    >
      <div className="profile">
        {error && <p role="alert">{error}</p>}
        {!stats && !error && <p role="status">正在读取练习记录…</p>}
        {stats && (
          <>
            <div className="profile-stats">
              <div>
                <span>
                  <Clock3 />
                  本周日均练习
                </span>
                <strong>{duration(stats.average)}</strong>
              </div>
              <div>
                <span>
                  <Trophy />
                  最长单次练习
                </span>
                <strong>{duration(stats.longest)}</strong>
              </div>
            </div>
            <Heatmap stats={stats} />
            <p>
              进入曲目页开始计时，切到后台暂停。本周日均按北京时间周一至今天计算。
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function Leaderboard({
  user,
  close,
  flush,
}: {
  user: User;
  close: () => void;
  flush: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Ranking[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    flush()
      .then(() => leaderboard(user.id))
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [user.id, flush]);

  return (
    <Dialog
      open
      onOpenChange={close}
      title="练习排行榜"
      description="本周累计练习时长 · 北京时间周一清零"
    >
      <div className="ranking">
        {error && <p role="alert">{error}</p>}
        {!error && !rows && <p role="status">正在读取排名…</p>}
        {rows && !rows.length && <p>本周还没人上榜，打开一首歌开始练习吧！</p>}
        {rows?.map((row) => (
          <div key={row.name} aria-current={row.me}>
            <b>{row.rank}</b>
            <span>
              {row.name}
              {row.me && "（我）"}
            </span>
            <strong>{duration(row.seconds)}</strong>
          </div>
        ))}
        {!!rows?.length && !rows.some((row) => row.me) && (
          <p>你本周还没有练习记录。</p>
        )}
      </div>
    </Dialog>
  );
}
