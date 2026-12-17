"use client";

import { useEffect, useRef, useState } from "react";
import { formatNumber } from "@/lib/format";

export default function ViewCount({ serverId }: { serverId: number }) {
  const [count, setCount] = useState<number | null>(null);
  const request = useRef<{ id: number; result: Promise<number> } | null>(null);

  useEffect(() => {
    if (request.current?.id !== serverId) {
      request.current = {
        id: serverId,
        result: fetch(`/api/speedtest/page-view/${serverId}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
          .then((response) => (response.ok ? response.json() : Promise.reject()))
          .then(({ viewCount }) => viewCount),
      };
    }

    let active = true;
    request.current.result
      .then((viewCount) => {
        if (active) setCount(viewCount);
      })
      .catch(() => {
        if (active) setCount(null);
      });
    return () => {
      active = false;
    };
  }, [serverId]);

  return <span aria-live="polite">{count === null ? "—" : formatNumber(count)}</span>;
}
