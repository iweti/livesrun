import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Image, LinearGradient, Rect, Stop } from 'react-native-svg';
import { color, styles } from '../theme';

export default function BrandHero({
  compact,
  action,
}: {
  compact: boolean;
  action?: React.ReactNode;
}) {
  return (
    <View style={[styles.hero, !compact && { minHeight: action ? 320 : 460 }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient
              id="hero-shade"
              x1="0%"
              y1="0%"
              x2={compact ? '0%' : '100%'}
              y2={compact ? '100%' : '0%'}
            >
              <Stop offset="0%" stopColor={color.bg} stopOpacity={compact ? 0 : 0.99} />
              <Stop
                offset={compact ? '48%' : '60%'}
                stopColor={color.bg}
                stopOpacity={compact ? 0.98 : 0.94}
              />
              <Stop
                offset="79%"
                stopColor={color.bg}
                stopOpacity={compact ? 0.99 : action ? 0.12 : 0.49}
              />
              <Stop offset="100%" stopColor={color.bg} stopOpacity={compact ? 1 : 0} />
            </LinearGradient>
          </Defs>
          <Image
            href={require('../../assets/runner-dawn.jpg')}
            width="100%"
            height={compact ? 228 : '100%'}
            preserveAspectRatio={action && !compact ? 'xMidYMin slice' : 'xMaxYMin slice'}
          />
          <Rect width="100%" height="100%" fill="url(#hero-shade)" />
        </Svg>
      </View>
      <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
        <Text
          accessibilityRole="header"
          style={[styles.heroTitle, compact && styles.heroTitleCompact]}
        >
          Cada corrida,{`\n`}
          <Text style={{ color: color.accent }}>uma história.</Text>
        </Text>
        <Text style={[styles.body, { maxWidth: 305 }]}>
          Registre corridas e caminhadas e acompanhe sua evolução no seu ritmo.
        </Text>
        {action && <View style={{ alignSelf: 'flex-start' }}>{action}</View>}
      </View>
    </View>
  );
}
