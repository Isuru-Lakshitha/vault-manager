import { useEffect, useState, useCallback } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { useBackLayer } from '../utils/backLayers';
import { setExitAsker } from '../utils/nativeBack';

/*
 * Android app only: pressing Back on the first page asks "Exit Vault Manager?"
 * instead of closing the app at once. Pressing Back again (or Stay) cancels.
 */
const ExitConfirm = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => setExitAsker(() => setOpen(true)), []);
  // While the question is showing, Back closes it (handled in main.jsx).
  useBackLayer(open, close);

  const exit = () => {
    setOpen(false);
    import('@capacitor/app').then(({ App }) => App.exitApp()).catch(() => {});
  };

  return (
    <ConfirmDialog
      open={open}
      title="Exit Vault Manager?"
      message="Are you sure you want to close the app?"
      confirmLabel="Exit"
      cancelLabel="Stay"
      onConfirm={exit}
      onCancel={close}
    />
  );
};

export default ExitConfirm;
