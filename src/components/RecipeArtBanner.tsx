import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { COLORS, RADII } from '../theme/tokens';

interface RecipeArtBannerProps {
  imageUri: string | null;
  categoryName: string;
  compact?: boolean;
}

function getCategoryIcon(categoryName: string): {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  bg: string;
  fg: string;
} {
  const lower = categoryName.toLowerCase();
  if (lower.includes('cake')) return { icon: 'cake-variant', bg: COLORS.primarySoft, fg: COLORS.primary };
  if (lower.includes('cookie')) return { icon: 'cookie', bg: COLORS.amberSoft, fg: COLORS.amber };
  if (lower.includes('bread')) return { icon: 'baguette', bg: COLORS.surfaceAlt, fg: '#8B5A2B' };
  if (lower.includes('dessert')) return { icon: 'cupcake', bg: COLORS.sageSoft, fg: COLORS.sage };
  return { icon: 'pot-steam', bg: COLORS.surfaceAlt, fg: COLORS.muted };
}

export const RecipeArtBanner: React.FC<RecipeArtBannerProps> = ({
  imageUri,
  categoryName,
  compact = false,
}) => {
  const styleCfg = getCategoryIcon(categoryName);

  if (imageUri) {
    return (
      <Image
        source={{ uri: imageUri }}
        style={[
          compact ? styles.compactImg : styles.heroImg,
          { backgroundColor: styleCfg.bg },
        ]}
        resizeMode="cover"
      />
    );
  }

  return (
    <View
      style={[
        compact ? styles.compactFallback : styles.heroFallback,
        { backgroundColor: styleCfg.bg },
      ]}
    >
      <MaterialCommunityIcons
        name={styleCfg.icon}
        size={compact ? 28 : 42}
        color={styleCfg.fg}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  compactImg: {
    width: 58,
    height: 58,
    borderRadius: RADII.md,
  },
  heroImg: {
    width: '100%',
    height: 140,
    borderRadius: RADII.md,
  },
  compactFallback: {
    width: 58,
    height: 58,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFallback: {
    width: '100%',
    height: 96,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
