import { StyleSheet, Text, View } from 'react-native';

import { tr } from '@/i18n';
import { colors, space } from '@/theme';

/** How to get the whole DiverLog+ history into SafetyStop through DiveCloud, step by step. */
export function diveCloudSteps(): string[] {
  return [
    tr('W DiverLog+ zgraj nurkowania z komputera, jak zwykle.'),
    tr('W DiverLog+ zaloguj się do DiveCloud (w ustawieniach konta) i zsynchronizuj logbook. Nurkowania trafią do chmury razem z godziną z telefonu, GPS, miejscem i notatkami.'),
    tr('Na divecloud.net, w „Files & folders”, sprawdź, że widać wszystkie nurkowania.'),
    tr('W SafetyStop: Więcej → Import nurkowań → „Zaloguj do DiveCloud i pobierz wszystko”. Zaloguj się tym samym kontem. Zrobisz to raz, potem aplikacja loguje się sama.'),
    tr('Poczekaj: nurkowania pobiorą się i zapiszą same. Zgrywanie z zegarka nie jest potrzebne, ponowny import doda tylko nowe, a ręcznie wpisane dane zostaną.'),
  ];
}

export function DiveCloudSteps() {
  return (
    <View style={styles.list}>
      {diveCloudSteps().map((text, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <Text style={styles.text}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s },
  row: { flexDirection: 'row', gap: space.s, alignItems: 'flex-start' },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  numText: { color: colors.onAccent, fontSize: 12, fontWeight: '800' },
  text: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
});
