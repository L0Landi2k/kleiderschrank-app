import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { isStudioAvailable } from '@/services/studio';
import { createTryOn, tryOnKey, useTryOn } from '@/services/studio/tryOn';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

/**
 * Virtuelle Anprobe als Kachel: zeigt das getragene Outfit oder einen Knopf
 * zum Erzeugen (kostet ca. 3–13 Cent, daher nur auf Wunsch).
 */
export function TryOnPanel({
  garments,
  style,
  testID = 'tryon',
}: {
  garments: Garment[];
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  useSettings((s) => s.geminiKey);
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
  );
  const result = useTryOn((s) => s.results[key]);
  const running = useTryOn((s) => !!s.running[key]);
  const error = useTryOn((s) => s.errors[key]);
  const available = isStudioAvailable();

  const start = (force = false) => {
    createTryOn(garments, { force }).catch(() => undefined);
  };

  return (
    <View testID={testID} style={[styles.box, style]}>
      {result ? (
        <>
          <Image
            source={{ uri: result.uri }}
            style={styles.image}
            contentFit="cover"
            transition={150}
            accessibilityLabel="Outfit angezogen"
          />
          {running ? (
            <View style={styles.overlay}>
              <ActivityIndicator color={colors.text} />
            </View>
          ) : available ? (
            <IconButton
              testID={`${testID}-regenerate`}
              icon="refresh"
              size={18}
              label="Anprobe neu erzeugen"
              filled
              style={styles.regen}
              onPress={() => start(true)}
            />
          ) : null}
        </>
      ) : running ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
          <Txt variant="caption" center>
            Outfit wird angezogen …{'\n'}ca. 10–20 s
          </Txt>
        </View>
      ) : available ? (
        <Pressable
          testID={`${testID}-generate`}
          accessibilityRole="button"
          accessibilityLabel="Anprobe erzeugen: Outfit angezogen zeigen"
          onPress={() => start()}
          style={({ pressed }) => [styles.center, pressed && { opacity: 0.6 }]}>
          <Ionicons name="body-outline" size={32} color={colors.text} />
          <Txt variant="label" center>
            Anprobe
          </Txt>
          <Txt variant="caption" center>
            {bodyUri ? 'Mit deinem Foto aus dem Studio' : 'Mit Modell. Eigenes Foto im Studio hinterlegen'}
          </Txt>
          {error ? (
            <Txt variant="caption" center style={{ color: colors.dislike }}>
              {error}
            </Txt>
          ) : null}
        </Pressable>
      ) : (
        <View style={styles.center}>
          <Ionicons name="body-outline" size={28} color={colors.textFaint} />
          <Txt variant="caption" center>
            Anprobe: Google-Schlüssel unter Profil → Shop-Fotos hinterlegen
          </Txt>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.tile, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlayLight },
  regen: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, width: 44, height: 44 },
});
