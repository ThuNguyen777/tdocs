import ComponentTypes from '@theme-original/NavbarItem/ComponentTypes';
import NavbarThemeIcon from '../../components/NavbarThemeIcon';
import NavbarAvatar from '../../components/NavbarAvatar';

// Registers the mockup's decorative navbar items (issue 0006). Declared in config as
// `{type: 'custom-themeIcon'}` and `{type: 'custom-avatar', label: '…'}`.
export default {
  ...ComponentTypes,
  'custom-themeIcon': NavbarThemeIcon,
  'custom-avatar': NavbarAvatar,
};
