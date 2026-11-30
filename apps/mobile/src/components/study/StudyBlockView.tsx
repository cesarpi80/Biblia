import {
  type BlockAnswer,
  blockContentSchemas,
  type BlockType,
  type PassageReadItem,
  referenceLabel,
  scripturePlainText,
  type StudyBlock,
} from '@bibleapp/shared';
import { colors, fontSizes, radii, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Pill } from '@/components/Pill';
import { useCurrentUser } from '@/lib/auth';
import { interFonts, scriptureFont } from '@/lib/theme';
import { ScriptureCard } from './ScriptureCard';

interface Accent {
  main: string;
  soft: string;
  dark: string;
}

export interface StudyBlockProps {
  block: StudyBlock;
  accent: Accent;
  version: string;
  passages: Map<string, PassageReadItem>;
  onSaveAnswer: (blockId: string, answer: BlockAnswer) => Promise<boolean>;
}

function parse<T extends BlockType>(type: T, content: unknown) {
  const result = blockContentSchemas[type].safeParse(content);
  return result.success ? (result.data as z.infer<(typeof blockContentSchemas)[T]>) : null;
}

function Box({ children, tone }: { children: ReactNode; tone?: string }) {
  return (
    <View style={[styles.box, tone ? { backgroundColor: tone, borderColor: tone } : null]}>
      {children}
    </View>
  );
}

function Reveal({
  question,
  answer,
  accent,
}: {
  question: string;
  answer: string;
  accent: Accent;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Box>
      <AppText variant="label">{question}</AppText>
      {open ? (
        <AppText>{answer}</AppText>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setOpen(true)}
          style={[styles.reveal, { borderColor: accent.main }]}
        >
          <AppText variant="label" style={{ color: accent.dark }}>
            {t('studies.tapToReveal')}
          </AppText>
        </Pressable>
      )}
    </Box>
  );
}

function Choice({
  blockId,
  question,
  options,
  initial,
  accent,
  onSaveAnswer,
}: {
  blockId: string;
  question: string;
  options: string[];
  initial: number | null;
  accent: Accent;
  onSaveAnswer: StudyBlockProps['onSaveAnswer'];
}) {
  const [selected, setSelected] = useState<number | null>(initial);
  return (
    <Box>
      <AppText variant="label">{question}</AppText>
      {options.map((option, index) => (
        <Pill
          key={index}
          label={option}
          selected={selected === index}
          accent={accent}
          onPress={() => {
            setSelected(index);
            void onSaveAnswer(blockId, { optionIndex: index });
          }}
        />
      ))}
    </Box>
  );
}

function Journal({
  blockId,
  prompt,
  initial,
  onSaveAnswer,
}: {
  blockId: string;
  prompt: string;
  initial: string;
  onSaveAnswer: StudyBlockProps['onSaveAnswer'];
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    if (await onSaveAnswer(blockId, { text })) setSaved(text);
    setSaving(false);
  };
  return (
    <Box>
      <AppText variant="label">{prompt}</AppText>
      <TextInput
        multiline
        value={text}
        onChangeText={setText}
        placeholder={t('studies.journalPlaceholder')}
        placeholderTextColor={colors.textSecondary}
        maxLength={5000}
        style={styles.journal}
        accessibilityLabel={prompt}
      />
      <AppText variant="secondary" style={styles.small}>
        {saved === text && text ? t('studies.answerSaved') : t('studies.journalPrivate')}
      </AppText>
      {text !== saved ? (
        <Button
          label={t('common.save')}
          variant="secondary"
          loading={saving}
          onPress={() => void save()}
        />
      ) : null}
    </Box>
  );
}

/** Practice mode hides every other word so the user can recall it. */
function Memory({
  reference,
  item,
  intro,
  accent,
  version,
}: {
  reference: string;
  item: PassageReadItem | undefined;
  intro: string | undefined;
  accent: Accent;
  version: string;
}) {
  const { t } = useTranslation();
  const [practice, setPractice] = useState(false);
  const words = item?.available ? scripturePlainText(item.content).split(' ') : [];
  return (
    <Box tone={accent.soft}>
      <AppText variant="label" style={{ color: accent.dark }}>
        {t('blockTypes.memory')}
      </AppText>
      {intro ? <AppText>{intro}</AppText> : null}
      {practice && words.length > 0 ? (
        <View style={styles.memoryCard}>
          <AppText variant="label" style={{ color: accent.main }}>
            {referenceLabel(reference, (code) => t(`books.${code}`))}
          </AppText>
          <AppText style={styles.memoryText}>
            {words
              .map((word, index) => (index % 2 === 1 ? '_'.repeat(Math.max(3, word.length)) : word))
              .join(' ')}
          </AppText>
        </View>
      ) : (
        <ScriptureCard reference={reference} item={item} accent={accent.main} version={version} />
      )}
      {words.length > 0 ? (
        <Button
          label={practice ? t('studies.showAll') : t('studies.practice')}
          variant="secondary"
          onPress={() => setPractice(!practice)}
        />
      ) : null}
    </Box>
  );
}

/** Members reach their own church; visitors look for a church near them. */
function Connect({ text, accent }: { text: string; accent: Accent }) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  return (
    <Box tone={accent.soft}>
      <AppText>{text}</AppText>
      <Button
        label={t('studies.talkToSomeone')}
        onPress={() => router.push(user.churchId ? '/church' : '/church/search')}
      />
    </Box>
  );
}

export function StudyBlockView({
  block,
  accent,
  version,
  passages,
  onSaveAnswer,
}: StudyBlockProps) {
  const { t } = useTranslation();
  const card = (index: number) => {
    const reference = block.passages[index] ?? '';
    return (
      <ScriptureCard
        reference={reference}
        item={passages.get(reference)}
        accent={accent.main}
        version={version}
      />
    );
  };

  switch (block.type) {
    case 'hook': {
      const content = parse('hook', block.content);
      return content ? <AppText style={styles.hook}>{content.text}</AppText> : null;
    }
    case 'passage': {
      const content = parse('passage', block.content);
      return (
        <View style={styles.stack}>
          {content?.intro ? <AppText>{content.intro}</AppText> : null}
          {card(0)}
        </View>
      );
    }
    case 'insight': {
      const content = parse('insight', block.content);
      return content ? (
        <View style={styles.stack}>
          <AppText variant="heading">{content.title}</AppText>
          <AppText>{content.body}</AppText>
        </View>
      ) : null;
    }
    case 'reveal': {
      const content = parse('reveal', block.content);
      return content ? (
        <Reveal question={content.question} answer={content.answer} accent={accent} />
      ) : null;
    }
    case 'choice': {
      const content = parse('choice', block.content);
      const initial =
        block.answer && 'optionIndex' in block.answer ? block.answer.optionIndex : null;
      return content ? (
        <Choice
          blockId={block.id}
          question={content.question}
          options={content.options}
          initial={initial}
          accent={accent}
          onSaveAnswer={onSaveAnswer}
        />
      ) : null;
    }
    case 'journal': {
      const content = parse('journal', block.content);
      const initial = block.answer && 'text' in block.answer ? block.answer.text : '';
      return content ? (
        <Journal
          blockId={block.id}
          prompt={content.prompt}
          initial={initial}
          onSaveAnswer={onSaveAnswer}
        />
      ) : null;
    }
    case 'compare': {
      const content = parse('compare', block.content);
      return (
        <Box>
          {card(0)}
          {card(1)}
          {content ? <AppText variant="label">{content.question}</AppText> : null}
        </Box>
      );
    }
    case 'action': {
      const content = parse('action', block.content);
      return content ? (
        <Box tone={accent.soft}>
          <AppText variant="label" style={{ color: accent.dark }}>
            {t('blockTypes.action')}
          </AppText>
          <AppText>{content.text}</AppText>
        </Box>
      ) : null;
    }
    case 'prayer': {
      const content = parse('prayer', block.content);
      return content ? (
        <Box>
          <AppText variant="label">{t('blockTypes.prayer')}</AppText>
          <AppText style={styles.prayer}>{content.text}</AppText>
        </Box>
      ) : null;
    }
    case 'memory': {
      const content = parse('memory', block.content);
      const reference = block.passages[0] ?? '';
      return (
        <Memory
          reference={reference}
          item={passages.get(reference)}
          intro={content?.intro}
          accent={accent}
          version={version}
        />
      );
    }
    case 'connect': {
      const content = parse('connect', block.content);
      return content ? <Connect text={content.text} accent={accent} /> : null;
    }
  }
}

const styles = StyleSheet.create({
  stack: { gap: spacing(3) },
  hook: { fontSize: fontSizes.lg, lineHeight: fontSizes.lg * 1.5 },
  box: {
    gap: spacing(3),
    padding: spacing(4),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
  },
  reveal: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radii.input,
  },
  journal: {
    minHeight: 120,
    padding: spacing(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.input,
    backgroundColor: colors.background,
    fontFamily: interFonts.regular,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  small: { fontSize: fontSizes.sm, lineHeight: fontSizes.sm * 1.4 },
  prayer: { fontStyle: 'italic' },
  memoryCard: {
    gap: spacing(2),
    padding: spacing(4),
    borderRadius: radii.input,
    backgroundColor: colors.surface,
  },
  memoryText: { fontFamily: scriptureFont, fontSize: fontSizes.lg, lineHeight: fontSizes.lg * 1.6 },
});
