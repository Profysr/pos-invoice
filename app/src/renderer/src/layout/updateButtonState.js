const LABELS = {
  idle: 'Check for updates',
  checking: 'Checking…',
  available: 'Download update',
  downloading: 'Downloading…',
  downloaded: 'Restart & install',
  none: 'Check again',
  error: 'Try again',
  inactive: 'Updates unavailable'
}

// The button's label and whether it can be clicked, for one updater status.
export function updateButtonState(status, progress = 0) {
  return {
    label: status === 'downloading' ? `Downloading ${Math.round(progress)}%` : LABELS[status],
    disabled: status === 'checking' || status === 'downloading' || status === 'inactive'
  }
}
