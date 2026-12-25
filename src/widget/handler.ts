import type {
  WidgetInfo,
  WidgetRepresentation,
  WidgetTaskHandlerProps,
} from 'react-native-android-widget';

import type { WidgetSnapshot } from '@/data/view/widgetView';

/** What Android asks of a widget: draw it when added, resized or due (every ~30 minutes). */
export interface TaskDeps {
  read: (refresh: boolean) => Promise<WidgetSnapshot | null>;
  draw: (snap: WidgetSnapshot | null, info: WidgetInfo) => WidgetRepresentation;
}

export function createTaskHandler({ read, draw }: TaskDeps) {
  return async ({ widgetAction, widgetInfo, renderWidget }: WidgetTaskHandlerProps) => {
    if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
    const show = async (refresh: boolean) => renderWidget(draw(await read(refresh), widgetInfo));
    try {
      // The stored figures first: the fetch may be slow, and Android gives the task 30 s.
      await show(false);
      if (widgetAction !== 'WIDGET_RESIZED') await show(true);
    } catch (e) {
      console.warn('widget update failed', e);
      // A new widget must not stay blank; an existing one keeps its last drawing.
      if (widgetAction === 'WIDGET_ADDED') renderWidget(draw(null, widgetInfo));
    }
  };
}
