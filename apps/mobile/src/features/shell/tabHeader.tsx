// A tab screen's header options (05 §3.3, S0-62): the title, and its action (the bell). iOS takes the action in
// its native large-title bar; Android draws LargeTitleBar, which is given the action itself, so the native
// header, hidden there, never holds a second copy of it. `hidden` is the screen's, while its own sheet is open;
// iOS covers the native bar by the sheet's own modal flag.
import { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { LargeTitleBar } from './LargeTitleBar';

export function tabHeader(title: string, action: () => ReactNode, hidden = false) {
  return Platform.OS === 'ios'
    ? { title, headerRight: action }
    : { title, header: () => <LargeTitleBar title={title} action={action()} hidden={hidden} /> };
}
