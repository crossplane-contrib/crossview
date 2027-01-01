import { Box, HStack, Portal, Text, Tooltip } from '@chakra-ui/react';
import { memo, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { layoutKindHealth } from '../../utils/dashboard.js';
import { colors } from '../../utils/theme.js';

export const ResourceKindHealthGrid = memo(function ResourceKindHealthGrid({ groups, onSelect }) {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 800, height: 300 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize(previous =>
        previous.width === width && previous.height === height ? previous : { width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Box ref={ref} position="relative" flex={1} minH="300px" w="100%">
      {!groups.length && <Text fontSize="sm">No resources found in the loaded snapshot.</Text>}
      {layoutKindHealth(groups, size.width, size.height).map(({ group, x, y, width, height }) => {
        const color = colors.resourceHealth[group.severity];
        const inset = Math.min(1, size.width * width / 400, size.height * height / 400);
        return (
          <Box key={group.key} position="absolute" left={`${x}%`} top={`${y}%`}
            width={`${width}%`} height={`${height}%`} p={`${inset}px`}>
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <Box as="button" type="button" onClick={() => onSelect(group.key)} cursor="pointer"
                  w="100%" h="100%" bg={color.background} color={color.text}
                  bgImage="linear-gradient(145deg, rgba(255,255,255,0.1), transparent 60%, rgba(0,0,0,0.1))"
                  borderRadius="sm" overflow="hidden" transition="filter 150ms ease"
                  display="flex" alignItems="center" justifyContent="center" px={2}
                  _hover={{ filter: 'brightness(1.15)' }}
                  _focusVisible={{ outline: `2px solid ${color.text}`, outlineOffset: '-3px' }}
                  aria-label={`${group.kind} (${group.group}): ${group.ready} healthy, ${group.notReady} unhealthy, ${group.unknown} unknown, ${group.total} total. Show resources`}>
                  <Text fontSize="sm" fontWeight="semibold" textAlign="center" truncate>{group.kind}</Text>
                </Box>
              </Tooltip.Trigger>
              <Portal>
                <Tooltip.Positioner>
                  <Tooltip.Content bg={colors.background.dark.header} color={colors.text.dark.primary}
                    border="1px solid" borderColor={colors.border.dark.strong} borderRadius="lg" p={3} minW="170px">
                    <Text fontWeight="semibold">{group.kind}</Text>
                    <Text fontSize="xs" opacity={0.75} mb={2}>{group.group}</Text>
                    {[
                      ['Healthy', group.ready], ['Unhealthy', group.notReady],
                      ['Unknown', group.unknown], ['Total', group.total],
                    ].map(([label, count]) => (
                      <HStack key={label} justify="space-between" gap={4} fontSize="xs">
                        <Text>{label}</Text><Text fontWeight="semibold">{count.toLocaleString()}</Text>
                      </HStack>
                    ))}
                  </Tooltip.Content>
                </Tooltip.Positioner>
              </Portal>
            </Tooltip.Root>
          </Box>
        );
      })}
    </Box>
  );
});

ResourceKindHealthGrid.propTypes = {
  onSelect: PropTypes.func.isRequired,
  groups: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string.isRequired, group: PropTypes.string.isRequired, kind: PropTypes.string.isRequired,
    total: PropTypes.number.isRequired, ready: PropTypes.number.isRequired,
    notReady: PropTypes.number.isRequired, unknown: PropTypes.number.isRequired,
    failurePercent: PropTypes.number, severity: PropTypes.oneOf(['green', 'yellow', 'orange', 'red', 'darkRed', 'unknown']).isRequired,
  })).isRequired,
};
