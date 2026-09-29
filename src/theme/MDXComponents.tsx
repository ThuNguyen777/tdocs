import MDXComponents from '@theme-original/MDXComponents';
import {Button, ButtonRow, Callout, Card, CardGrid, GitHubButton, Step, Steps, VisuallyHidden} from '../components/ContentBlocks';

// Content blocks usable in every MDX page without an import (issue 0014). MDXComponents is Safe to eject;
// spreading the original keeps every stock mapping (headings, code, links, …).
export default {
  ...MDXComponents,
  Callout,
  CardGrid,
  Card,
  Steps,
  Step,
  ButtonRow,
  Button,
  GitHubButton,
  VisuallyHidden,
};
