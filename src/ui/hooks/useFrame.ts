import { Platform, useWindowDimensions } from 'react-native';

const PHONE_WIDTH = 430;
const PHONE_HEIGHT = 900;

/** The size of the app's own area. On a wide web page the preview is drawn as a phone. */
export function useFrame(): { width: number; height: number; framed: boolean } {
  const { width, height } = useWindowDimensions();
  const framed = Platform.OS === 'web' && width > 600;
  return framed ? { width: PHONE_WIDTH, height: Math.min(PHONE_HEIGHT, height - 40), framed } : { width, height, framed };
}
