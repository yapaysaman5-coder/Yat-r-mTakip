/**
 * App entry. On the web the Skia drawing engine (CanvasKit, WebAssembly) has to be loaded
 * before any chart module is evaluated, so the router starts once it is ready. Android and
 * iOS link Skia natively and start the router straight away.
 */
import { Platform } from 'react-native';

if (Platform.OS === 'web') {
  const { LoadSkiaWeb } = require('@shopify/react-native-skia/lib/module/web');
  const wasm = require('canvaskit-wasm/bin/full/canvaskit.wasm');
  const url = typeof wasm === 'string' ? wasm : (wasm?.uri ?? wasm?.default ?? String(wasm));
  LoadSkiaWeb({ locateFile: () => url })
    .catch((e) => console.error('Skia could not be loaded', e))
    .then(() => require('expo-router/entry'));
} else {
  // The alarm check is defined before anything else: Android may start the app only to run it.
  require('./src/notify/notifier');
  // The home screen widget's task, for the same reason.
  if (Platform.OS === 'android') require('./src/widget/register').registerWidgets();
  require('expo-router/entry');
}
