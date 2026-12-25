import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { createTaskHandler } from './handler';
import { drawWidget, readWidget } from './source';

/** Called at app start: Android may start the app only to draw a widget. */
export function registerWidgets(): void {
  registerWidgetTaskHandler(createTaskHandler({ read: readWidget, draw: drawWidget }));
}
