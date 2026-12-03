import { useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { Bluetooth, DeviceIcon, Lock, Wifi } from "../../ui/icons";
import { BarTrack, PillButton, Segmented } from "../../ui/primitives";

type BtViewTab = "devices" | "wifi" | "speed";

export default function BluetoothView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const [tab, setTab] = useState<BtViewTab>("devices");

  return (
    <div className="h-full flex flex-col gap-2.5 pt-2">
      {/* Header Radios + Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => demoActions.toggleRadio("bluetooth")}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-notch-panel bg-notch-faint hover:bg-notch-fg/10 text-left"
          >
            <span
              className={`size-6 rounded-full grid place-items-center ${
                data.radios.bluetooth
                  ? "bg-notch-blue text-white"
                  : "bg-notch-fg/10 text-notch-dim"
              }`}
            >
              <Bluetooth className="size-3.5" />
            </span>
            <span className="leading-tight">
              <b className="block text-notch-sm">Bluetooth</b>
              <small className="block text-notch-2xs text-notch-dim">
                {data.radios.bluetooth ? "On" : "Off"}
              </small>
            </span>
          </button>

          <button
            type="button"
            onClick={() => demoActions.toggleRadio("wifi")}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-notch-panel bg-notch-faint hover:bg-notch-fg/10 text-left"
          >
            <span
              className={`size-6 rounded-full grid place-items-center ${
                data.radios.wifi
                  ? "bg-notch-blue text-white"
                  : "bg-notch-fg/10 text-notch-dim"
              }`}
            >
              <Wifi className="size-3.5" />
            </span>
            <span className="leading-tight">
              <b className="block text-notch-sm">Wi-Fi</b>
              <small className="block text-notch-2xs text-notch-dim">
                {data.radios.wifi ? "Studio 5G" : "Off"}
              </small>
            </span>
          </button>
        </div>

        <Segmented<BtViewTab>
          value={tab}
          onChange={setTab}
          options={[
            { id: "devices", label: "Devices" },
            { id: "wifi", label: "Networks" },
            { id: "speed", label: "Speed test" },
          ]}
        />
      </div>

      {/* Tab Body */}
      {tab === "devices" && (
        <div className="flex-1 min-h-0 grid grid-cols-4 gap-2 overflow-y-auto thin-scrollbar content-start">
          {data.bluetooth.map((dev) => (
            <div
              key={dev.id}
              className="rounded-notch-card bg-notch-card p-2.5 flex flex-col justify-between gap-2"
            >
              <div
                className={`flex items-center gap-2 ${
                  dev.connected ? "" : "opacity-50"
                }`}
              >
                <DeviceIcon kind={dev.kind} className="size-4 flex-none" />
                <span className="text-notch-sm font-semibold truncate">
                  {dev.name}
                </span>
              </div>
              <div
                className={`space-y-1 ${dev.connected ? "" : "opacity-50"}`}
              >
                <div className="flex justify-between text-notch-2xs text-notch-dim">
                  <span>{dev.connected ? "Connected" : "Paired"}</span>
                  <span className="tabular-nums">{dev.battery}%</span>
                </div>
                <BarTrack
                  percent={dev.battery}
                  color={dev.battery <= 20 ? "#ff453a" : "#30d158"}
                />
              </div>
              <PillButton
                size="sm"
                shape="control"
                variant={dev.connected ? "default" : "primary"}
                onClick={() => demoActions.toggleBtDevice(dev.id)}
                className="mt-1 justify-center"
              >
                {dev.connected ? "Disconnect" : "Connect"}
              </PillButton>
            </div>
          ))}
        </div>
      )}

      {tab === "wifi" && (
        <div className="flex-1 min-h-0 grid grid-cols-2 gap-2 overflow-y-auto thin-scrollbar content-start">
          {data.wifiNetworks.map((net) => (
            <div
              key={net.ssid}
              className={`h-13.5 px-3 rounded-notch-panel flex items-center gap-2.5 ${
                net.connected
                  ? "bg-notch-blue/16"
                  : "bg-notch-card"
              }`}
            >
              <Wifi
                className={`size-4 flex-none ${
                  net.connected ? "text-notch-blue" : "text-notch-dim"
                }`}
              />
              <div className="flex-1 min-w-0 leading-tight">
                <b className="block text-notch-base font-semibold truncate">
                  {net.ssid}
                </b>
                <small className="block text-notch-2xs text-notch-dim">
                  {net.band} · {net.quality}%
                </small>
              </div>
              {net.secure && (
                <Lock className="size-3 text-notch-dim flex-none" />
              )}
              <button
                type="button"
                onClick={() => demoActions.connectWifi(net.ssid)}
                className={`px-2.5 h-6 rounded-notch-control text-notch-xs font-semibold ${
                  net.connected
                    ? "bg-notch-fg/10"
                    : "bg-notch-blue text-white"
                }`}
              >
                {net.connected ? "Disconnect" : "Connect"}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === "speed" && <BluetoothSpeedTest />}
    </div>
  );
}

function BluetoothSpeedTest() {
  const { data, speedtestRun } = useDemoStore();
  return (
    <div className="flex-1 flex flex-col justify-between gap-2">
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-notch-card bg-notch-card p-3 flex flex-col gap-1">
          <span className="text-notch-xs font-semibold text-notch-dim">
            Ping
          </span>
          <span className="text-notch-kpi font-bold tabular-nums">
            {data.speedtest.ping}{" "}
            <small className="text-notch-xs font-normal text-notch-dim">
              ms
            </small>
          </span>
          <BarTrack
            percent={speedtestRun ? 70 : 100}
            color="#ffd60a"
          />
        </div>

        <div className="rounded-notch-card bg-notch-card p-3 flex flex-col gap-1">
          <span className="text-notch-xs font-semibold text-notch-dim">
            Download
          </span>
          <span className="text-notch-kpi font-bold tabular-nums">
            {data.speedtest.down}{" "}
            <small className="text-notch-xs font-normal text-notch-dim">
              Mbps
            </small>
          </span>
          <BarTrack
            percent={speedtestRun ? 45 : 100}
            color="#30d158"
          />
        </div>

        <div className="rounded-notch-card bg-notch-card p-3 flex flex-col gap-1">
          <span className="text-notch-xs font-semibold text-notch-dim">
            Upload
          </span>
          <span className="text-notch-kpi font-bold tabular-nums">
            {data.speedtest.up}{" "}
            <small className="text-notch-xs font-normal text-notch-dim">
              Mbps
            </small>
          </span>
          <BarTrack
            percent={speedtestRun ? 20 : 100}
            color="#ff9f0a"
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <PillButton
          variant="primary"
          onClick={() =>
            speedtestRun
              ? demoActions.cancelSpeedtest()
              : demoActions.startSpeedtest()
          }
        >
          {speedtestRun ? "Cancel" : "Run Speed Test"}
        </PillButton>
        <span className="text-notch-xs text-notch-dim">
          {speedtestRun
            ? "Testing demo throughput…"
            : `Server ${data.speedtest.colo} · Last test completed`}
        </span>
      </div>
    </div>
  );
}
