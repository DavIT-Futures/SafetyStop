import { Ionicons } from '@expo/vector-icons';
import { Directory, File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { addPhoto, deletePhoto, listPhotos, Photo, setDiveGps } from '@/db/database';
import { useQuery } from '@/db/store';
import { diag } from '@/diagnostics';
import { colors, space } from '@/theme';

import { tr } from '@/i18n';

/** Degrees from EXIF (number, "12.3" or [deg, min, sec]) with N/S/E/W reference. */
function exifCoord(value: unknown, ref: unknown): number | null {
  let deg: number;
  if (Array.isArray(value) && value.length >= 3) deg = Number(value[0]) + Number(value[1]) / 60 + Number(value[2]) / 3600;
  else deg = typeof value === 'number' ? value : typeof value === 'string' ? parseFloat(value) : NaN;
  if (!Number.isFinite(deg)) return null;
  if ((ref === 'S' || ref === 'W') && deg > 0) deg = -deg;
  return deg;
}

export function exifPosition(exif: Record<string, unknown> | null | undefined): { lat: number; lon: number } | null {
  if (!exif) return null;
  const lat = exifCoord(exif.GPSLatitude, exif.GPSLatitudeRef);
  const lon = exifCoord(exif.GPSLongitude, exif.GPSLongitudeRef);
  if (lat === null || lon === null || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/** "2026:12:07 10:15:00" → "2026-12-07T10:15:00" */
function exifTime(exif: Record<string, unknown> | null | undefined): string | null {
  const v = exif?.DateTimeOriginal ?? exif?.DateTime;
  if (typeof v !== 'string') return null;
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}` : null;
}

const photoDir = () => {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

/** Photos of a dive: add from the gallery or camera, view full screen, delete. */
export function DivePhotos({ diveId, hasGps }: { diveId: number; hasGps: boolean }) {
  const photos = useQuery(() => listPhotos(diveId), [diveId]);
  const [open, setOpen] = useState<Photo | null>(null);

  const save = async (assets: ImagePicker.ImagePickerAsset[]) => {
    let gpsFromPhoto: { lat: number; lon: number } | null = null;
    for (const [i, a] of assets.entries()) {
      try {
        const ext = (a.fileName?.split('.').pop() ?? 'jpg').toLowerCase();
        const dest = new File(photoDir(), `${diveId}-${Date.now()}-${i}.${ext}`);
        await new File(a.uri).copy(dest);
        const pos = exifPosition(a.exif as Record<string, unknown> | null);
        if (pos && !gpsFromPhoto) gpsFromPhoto = pos;
        await addPhoto({ diveId, uri: dest.uri, lat: pos?.lat ?? null, lon: pos?.lon ?? null, takenAt: exifTime(a.exif as Record<string, unknown> | null) });
      } catch (e) {
        diag('W', `Photo: ${(e as Error).message}`);
      }
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (gpsFromPhoto && !hasGps) {
      await setDiveGps([diveId], gpsFromPhoto.lat, gpsFromPhoto.lon, 'photo');
      Alert.alert(tr('Położenie ze zdjęcia'), tr('Zdjęcie miało współrzędne GPS, więc zapisałem je jako położenie nurkowania. Zobacz podpowiedzi miejsc wyżej.'));
    }
  };

  const pick = async (source: 'library' | 'camera') => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: true };
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return;
        const r = await ImagePicker.launchCameraAsync(options);
        if (!r.canceled) await save(r.assets);
      } else {
        const r = await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: 20 });
        if (!r.canceled) await save(r.assets);
      }
    } catch (e) {
      Alert.alert(tr('Zdjęcia'), (e as Error).message);
    }
  };

  const add = () =>
    Alert.alert(tr('Dodaj zdjęcia'), undefined, [
      { text: tr('Z galerii'), onPress: () => pick('library') },
      { text: tr('Zrób zdjęcie'), onPress: () => pick('camera') },
      { text: tr('Anuluj'), style: 'cancel' },
    ]);

  const remove = (p: Photo) =>
    Alert.alert(tr('Usunąć zdjęcie?'), tr('Zostanie usunięte z logbooka (oryginał w galerii zostaje).'), [
      { text: tr('Anuluj'), style: 'cancel' },
      {
        text: tr('Usuń'),
        style: 'destructive',
        onPress: async () => {
          const uri = await deletePhoto(p.id);
          setOpen(null);
          try {
            if (uri) new File(uri).delete();
          } catch {
            // Already gone.
          }
        },
      },
    ]);

  const list = photos.data ?? [];

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {list.map((p) => (
          <Pressable key={p.id} onPress={() => setOpen(p)}>
            <Image source={{ uri: p.uri }} style={styles.thumb} />
          </Pressable>
        ))}
        <Pressable onPress={add} style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}>
          <Ionicons name="camera-outline" size={26} color={colors.accent} />
          <Text style={styles.addText}>{tr('Dodaj')}</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={styles.viewer}>
          {open ? <Image source={{ uri: open.uri }} style={styles.full} resizeMode="contain" /> : null}
          <View style={styles.viewerBar}>
            <Pressable onPress={() => open && remove(open)} hitSlop={12}>
              <Ionicons name="trash-outline" size={26} color={colors.text} />
            </Pressable>
            <Pressable onPress={() => setOpen(null)} hitSlop={12}>
              <Ionicons name="close" size={30} color={colors.text} />
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  strip: { gap: space.s, paddingVertical: space.xs },
  thumb: { width: 96, height: 96, borderRadius: 10, backgroundColor: colors.surface },
  add: {
    width: 96,
    height: 96,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.surface,
  },
  addText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center' },
  full: { width: '100%', height: '85%' },
  viewerBar: { position: 'absolute', top: 48, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xl },
});
