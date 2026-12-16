import type {ReactNode} from 'react';

// Docusaurus's own three-state toggle is replaced by the light/dark buttons in the navbar and footer (issue 0012).
// This component (Safe to swizzle) is what both the navbar and the mobile menu header render, so returning
// nothing removes the stock toggle everywhere without touching the Unsafe Navbar components.
export default function ColorModeToggle(): ReactNode {
  return null;
}
