"use client";
import { useEffect, useRef } from "react";
import type { GlobeEvent, GlobeTrace } from "@/lib/overview";
import type { Health } from "@/lib/discover";
import { segmentDurations } from "@/lib/atlas/trace";

type Activity = { traces: GlobeTrace[]; events: GlobeEvent[] };

type Props = { markers: { lat: number; lng: number }[]; activity?: Promise<Activity>; focus?: { lat: number; lng: number; health: Health }; className?: string };

const HEALTH_COLOR = { online: "#22c55e", degraded: "#eab308", offline: "#ef4444" } as const;
const LEG_STEPS = 24; // samples per hop-to-hop arc
const TRACE_MS = 3500; // one packet's trip, split across legs by the RTT each leg adds
const TRACE_GAP_MS = 1600; // between trace starts
const FADE_MS = 1500;
const PULSE_MS = 2600;
const PULSES = 5; // rings on screen at once

const rad = Math.PI / 180;

/**
 * Every service's locations as dots. On the homepage (activity): recent traceroutes replayed hop by hop and status changes pulsing.
 * On a detail page (focus): turned to face one server, which pulses in its health colour.
 */
export default function LiveGlobe({ markers, activity, focus, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};

    // Loaded lazily so three.js stays out of the page's initial bundle.
    import("three").then((THREE) => {
      if (disposed) return;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const vec = (lat: number, lng: number, r = 1) => new THREE.Vector3(Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad), Math.cos(lat * rad) * Math.cos(lng * rad)).multiplyScalar(r);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      host.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10);
      camera.position.z = focus ? 3.6 : 4.1; // focused: a little closer, still the whole globe
      const tilt = new THREE.Group();
      // Unfocused, tilt north: most servers are north of the equator.
      tilt.rotation.x = focus ? Math.min(1.2, Math.max(-1.2, focus.lat * rad)) : 0.35;
      const spin = new THREE.Group();
      spin.rotation.y = focus ? -focus.lng * rad : -0.3;
      tilt.add(spin);
      scene.add(tilt);
      const disposables: { dispose(): void }[] = [];
      const keep = <T extends { dispose(): void }>(item: T) => (disposables.push(item), item);

      const dot = document.createElement("canvas");
      dot.width = dot.height = 32;
      const ctx = dot.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(16, 16, 15, 0, Math.PI * 2);
      ctx.fill();
      const sprite = keep(new THREE.CanvasTexture(dot));

      const sphereMaterial = keep(new THREE.MeshBasicMaterial());
      spin.add(new THREE.Mesh(keep(new THREE.SphereGeometry(1, 64, 48)), sphereMaterial));

      // Soft rim in the accent colour.
      const glowMaterial = keep(
        new THREE.ShaderMaterial({
          uniforms: { color: { value: new THREE.Color() } },
          vertexShader: "varying vec3 vNormal; void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader:
            "uniform vec3 color; varying vec3 vNormal; void main() { float i = pow(max(0.0, 0.7 + dot(vNormal, vec3(0.0, 0.0, 1.0))), 4.0); gl_FragColor = vec4(color, min(i, 1.0) * 0.5); }",
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
        }),
      );

      const glow = new THREE.Mesh(keep(new THREE.SphereGeometry(1.1, 48, 32)), glowMaterial);
      scene.add(glow);

      const grid: number[] = [];
      for (let lat = -60; lat <= 60; lat += 30) for (let lng = 0; lng < 360; lng += 3) grid.push(...vec(lat, lng, 1.001).toArray(), ...vec(lat, lng + 3, 1.001).toArray());
      for (let lng = 0; lng < 360; lng += 30) for (let lat = -90; lat < 90; lat += 3) grid.push(...vec(lat, lng, 1.001).toArray(), ...vec(lat + 3, lng, 1.001).toArray());
      const gridGeometry = keep(new THREE.BufferGeometry());
      gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(grid, 3));
      const gridMaterial = keep(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.25 }));
      spin.add(new THREE.LineSegments(gridGeometry, gridMaterial));

      const markerGeometry = keep(new THREE.BufferGeometry());
      markerGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          markers.flatMap((m) => vec(m.lat, m.lng, 1.003).toArray()),
          3,
        ),
      );

      const markerMaterial = keep(new THREE.PointsMaterial({ size: 2.5, sizeAttenuation: false, map: sprite, transparent: true, opacity: 0.8, depthWrite: false }));

      spin.add(new THREE.Points(markerGeometry, markerMaterial));

      // Traceroutes: one arc per hop-to-hop leg, lifted by its length, drawn in behind a packet that moves at the pace of the measured RTT.
      type Trace = {
        line: InstanceType<typeof THREE.Line>;
        material: InstanceType<typeof THREE.LineBasicMaterial>;
        packet: InstanceType<typeof THREE.Sprite>;
        ends: number[];
        count: number;
        positions: Float32Array;
      };

      const traces: Trace[] = [];
      const packetMaterial = keep(new THREE.SpriteMaterial({ map: sprite, transparent: true, depthWrite: false }));

      const addTraces = (paths: GlobeTrace[]) =>
        paths.forEach(({ points }) => {
          const positions: number[] = [];
          for (let leg = 0; leg + 1 < points.length; leg++) {
            const a = vec(points[leg].lat, points[leg].lng),
              b = vec(points[leg + 1].lat, points[leg + 1].lng);
            const lift = 0.01 + a.angleTo(b) * 0.35;
            for (let step = leg ? 1 : 0; step <= LEG_STEPS; step++) {
              const t = step / LEG_STEPS;
              positions.push(
                ...a
                  .clone()
                  .lerp(b, t)
                  .normalize()
                  .multiplyScalar(1.004 + Math.sin(Math.PI * t) * lift)
                  .toArray(),
              );
            }
          }

          const durations = segmentDurations(
            points.map((point) => point.rtt),
            TRACE_MS,
            250,
          );

          const ends = durations.map((_, leg) => durations.slice(0, leg + 1).reduce((sum, ms) => sum + ms, 0));

          const geometry = keep(new THREE.BufferGeometry());
          geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
          const material = keep(new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }));
          const line = new THREE.Line(geometry, material);
          const packet = new THREE.Sprite(packetMaterial);
          packet.scale.setScalar(0.045);
          spin.add(line, packet);
          traces.push({ line, material, packet, ends, count: positions.length / 3, positions: new Float32Array(positions) });
        });

      // Status changes: a ring that spreads and fades at the server's location, coloured by its new health.
      type Pulse = { mesh: InstanceType<typeof THREE.Mesh>; material: InstanceType<typeof THREE.MeshBasicMaterial> };

      const ringGeometry = keep(new THREE.RingGeometry(0.75, 1, 48));
      const pulses: Pulse[] = [];
      let events: GlobeEvent[] = [];
      let nextEvent = 0;
      const placePulse = (pulse: Pulse) => {
        const event = events[nextEvent++ % events.length];
        const normal = vec(event.lat, event.lng);
        pulse.mesh.position.copy(normal).multiplyScalar(1.005);
        pulse.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        pulse.material.color.set(event.health ? HEALTH_COLOR[event.health] : accent);
      };

      const addPulses = (list: GlobeEvent[]) => {
        events = list;
        if (!events.length) return;
        for (let i = 0; i < Math.min(PULSES, events.length); i++) {
          const material = keep(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));

          const pulse = { mesh: new THREE.Mesh(ringGeometry, material), material };
          placePulse(pulse);
          spin.add(pulse.mesh);
          pulses.push(pulse);
        }
      };

      const accent = new THREE.Color();
      const applyTheme = () => {
        const style = getComputedStyle(host);
        const color = (name: string) => new THREE.Color(style.getPropertyValue(name).trim());
        accent.copy(color("--accent"));
        sphereMaterial.color.copy(color("--foreground"));
        gridMaterial.color.copy(color("--borders"));
        markerMaterial.color.copy(accent);
        glowMaterial.uniforms.color.value.copy(accent);
        packetMaterial.color.copy(style.colorScheme === "dark" ? new THREE.Color("#fff") : accent);
        traces.forEach((trace) => trace.material.color.copy(accent));
      };

      const resize = () => {
        const size = host.clientWidth;
        renderer.setSize(size, size);
      };

      resize();

      let elapsed = 0;
      const render = (dt: number) => {
        elapsed += dt * 1000;
        if (!reduced && !dragging && !focus) spin.rotation.y += dt * 0.08;
        const cycle = Math.max(traces.length * TRACE_GAP_MS, TRACE_MS + FADE_MS + TRACE_GAP_MS);
        traces.forEach((trace, index) => {
          const t = reduced ? TRACE_MS : (elapsed - index * TRACE_GAP_MS + cycle) % cycle;
          const leg = trace.ends.findIndex((end) => t < end);
          const total = trace.ends.at(-1)!;
          const travelling = leg !== -1 && !reduced;
          // Sample index along the polyline the packet has reached.
          const at = travelling ? (leg + (t - (trace.ends[leg - 1] ?? 0)) / (trace.ends[leg] - (trace.ends[leg - 1] ?? 0))) * LEG_STEPS : trace.count - 1;
          trace.line.geometry.setDrawRange(0, Math.ceil(at) + 1);
          trace.material.opacity = reduced ? 0.6 : 0.8 * Math.max(0, 1 - Math.max(0, t - total) / FADE_MS);
          trace.packet.visible = travelling;
          if (travelling) {
            const i = Math.floor(at),
              f = at - i,
              p = trace.positions;
            trace.packet.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).lerp(new THREE.Vector3(p[i * 3 + 3], p[i * 3 + 4], p[i * 3 + 5]), f);
          }
        });

        pulses.forEach((pulse, index) => {
          const phase = reduced ? 0.4 : ((elapsed + (index * PULSE_MS) / pulses.length) % PULSE_MS) / PULSE_MS;
          if (!reduced && phase < (dt * 1000) / PULSE_MS) placePulse(pulse);
          pulse.mesh.scale.setScalar(0.01 + phase * (focus ? 0.12 : 0.07));
          pulse.material.opacity = 1 - phase;
        });

        renderer.render(scene, camera);
      };

      // Drag to turn the globe; it resumes spinning on release.
      let dragging = false;
      let lastX = 0,
        lastY = 0;
      const canvas = renderer.domElement;
      canvas.style.touchAction = "pan-y";
      canvas.style.cursor = "grab";
      const onDown = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = "grabbing";
      };

      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        spin.rotation.y += (e.clientX - lastX) * 0.006;
        tilt.rotation.x = Math.min(1.2, Math.max(-1.2, tilt.rotation.x + (e.clientY - lastY) * 0.004));
        lastX = e.clientX;
        lastY = e.clientY;
        if (reduced) render(0);
      };

      const onUp = () => {
        dragging = false;
        canvas.style.cursor = "grab";
      };

      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);

      let raf = 0;
      let last = performance.now();
      let visible = true;
      const loop = (now: number) => {
        render(Math.min((now - last) / 1000, 0.1));
        last = now;
        raf = requestAnimationFrame(loop);
      };

      const start = () => {
        cancelAnimationFrame(raf);
        if (reduced) render(0);
        else {
          last = performance.now();
          raf = requestAnimationFrame(loop);
        }
      };

      applyTheme();
      if (focus) {
        const marker = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: sprite, color: focus.health ? HEALTH_COLOR[focus.health] : accent })));

        marker.position.copy(vec(focus.lat, focus.lng, 1.006));
        marker.scale.setScalar(0.05);
        spin.add(marker);
        addPulses([focus, focus, focus]);
      }

      start();
      requestAnimationFrame(() => (canvas.style.opacity = "1"));

      activity?.then(
        (data) => {
          if (disposed) return;
          addTraces(data.traces);
          addPulses(data.events);
          applyTheme();
          if (reduced) render(0);
        },
        () => {},
      ); // the globe still works without activity

      // Stop rendering while the globe is scrolled out of view.
      const io = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting === visible) return;
        visible = entry.isIntersecting;
        if (visible) start();
        else cancelAnimationFrame(raf);
      });

      io.observe(host);
      const ro = new ResizeObserver(() => {
        resize();
        if (reduced) render(0);
      });

      ro.observe(host);
      const themeObserver = new MutationObserver(() => {
        applyTheme();
        if (reduced) render(0);
      });

      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

      cleanup = () => {
        cancelAnimationFrame(raf);
        io.disconnect();
        ro.disconnect();
        themeObserver.disconnect();
        disposables.forEach((item) => item.dispose());
        renderer.forceContextLoss(); // release the WebGL context now; browsers cap how many stay alive
        renderer.dispose();
        canvas.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [markers, activity, focus]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label="Globe of server and probe locations, with recent traceroutes and status changes"
      className={`aspect-square [&>canvas]:opacity-0 [&>canvas]:transition-opacity [&>canvas]:duration-1000 ${className ?? ""}`}
    />
  );
}
