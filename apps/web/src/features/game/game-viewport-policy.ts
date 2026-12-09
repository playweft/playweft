interface DeviceIdentity {
  userAgent: string;
  maxTouchPoints: number;
  userAgentData?: { mobile: boolean; platform: string };
}

export function gameDeviceEnvironment(
  device: DeviceIdentity = navigator,
): "mobile" | "desktop" | "unknown" {
  const { userAgent, maxTouchPoints, userAgentData } = device;
  // iPadOS can identify as macOS when requesting desktop websites. Touch is
  // evidence only for this specific exception, never a general mobile test.
  if (
    userAgentData?.mobile === true ||
    /^(Android|iOS)$/i.test(userAgentData?.platform ?? "") ||
    /Android|iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
  )
    return "mobile";

  if (
    /^(Windows|macOS|Linux|Chrome OS|Chromium OS)$/i.test(
      userAgentData?.platform ?? "",
    ) ||
    /Windows|Macintosh|Mac OS X|X11|Linux|CrOS/i.test(userAgent)
  )
    return "desktop";

  return "unknown";
}

export function gameDeviceEnvironmentKey(
  device: DeviceIdentity = navigator,
): string {
  return [
    gameDeviceEnvironment(device),
    device.userAgent,
    device.userAgentData?.platform,
    device.userAgentData?.mobile,
  ].join(":");
}

/** Recovery is based on the unmet orientation and available capabilities.
 * Browser-specific workarounds may request external guidance; API failures
 * alone never imply that the entire browser cannot run the game. */
export function gameOrientationRecovery({
  mobile,
  orientationMatches,
  nativeLockAvailable,
  nativeLockUnsupported,
  externalBrowserRequired,
}: {
  mobile: boolean;
  orientationMatches: boolean;
  nativeLockAvailable: boolean;
  nativeLockUnsupported: boolean;
  externalBrowserRequired: boolean;
}): "none" | "native" | "manual" | "external" {
  if (!mobile || orientationMatches) return "none";
  if (externalBrowserRequired) return "external";
  return nativeLockAvailable && !nativeLockUnsupported ? "native" : "manual";
}
