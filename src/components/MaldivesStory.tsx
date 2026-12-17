import { StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { MALDIVES_SVG } from '@/data/maldivesArt';
import { tr } from '@/i18n';
import { colors, space } from '@/theme';

/** Where the app was born: a dive safari in the Maldives, written with prompts on a phone between dives. */
export function MaldivesStory() {
  return (
    <View style={styles.card}>
      <View style={styles.art}>
        <SvgXml xml={MALDIVES_SVG} width="100%" height="100%" />
      </View>
      <View style={styles.body}>
        <Text style={styles.kicker}>{tr('Malediwy · nurkowe safari · grudzień 2026')}</Text>
        <Text style={styles.title}>{tr('Powstała na Malediwach')}</Text>
        <Text style={styles.text}>{tr('SafetyStop powstał na Malediwach, podczas nurkowego safari. Cały kod był pisany promptami na telefonie, na pokładzie łodzi, w przerwach między nurkowaniami.')}</Text>
        <Text style={styles.text}>{tr('Rano manty krążące nad stacją czyszczenia, w kanale rekiny rafowe, na piasku płaszczki. A między jednym zejściem a drugim, z ręcznikiem na ramionach, kolejna wersja logbooka. Następne nurkowanie było od razu jej testem.')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginTop: space.l },
  art: { width: '100%', aspectRatio: 16 / 9 },
  body: { padding: space.l, gap: space.s },
  kicker: { color: colors.accent, fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  text: { color: colors.muted, fontSize: 14, lineHeight: 21 },
});
