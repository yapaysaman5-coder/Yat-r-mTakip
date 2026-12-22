import { Redirect } from 'expo-router';

/** Piyasalar became the İzleme tab; old links land there. */
export default function MarketsRedirect() {
  return <Redirect href="/(tabs)/izleme" />;
}
