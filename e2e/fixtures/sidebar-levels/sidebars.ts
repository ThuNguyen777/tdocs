import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  main: [
    {type: 'doc', id: 'top', label: 'Top page', className: 'sidebar-icon--home'},
    {type: 'doc', id: 'plain', label: 'Top page without icon'},
    {
      type: 'category',
      label: 'Fixed group',
      collapsible: false,
      items: [{type: 'doc', id: 'first', label: 'Fixed item', className: 'sidebar-icon--cube'}],
    },
    {
      type: 'category',
      label: 'Folding group',
      collapsed: false,
      items: [
        {type: 'doc', id: 'deep-one', label: 'Second level', className: 'sidebar-icon--server'},
        {
          type: 'category',
          label: 'Nested group',
          collapsed: false,
          items: [{type: 'doc', id: 'deep-two', label: 'Third level', className: 'sidebar-icon--database'}],
        },
        {
          type: 'category',
          label: 'Nested page',
          link: {type: 'doc', id: 'nested-linked'},
          items: [{type: 'doc', id: 'nested-child', label: 'Nested child'}],
        },
      ],
    },
    {
      type: 'category',
      label: 'Linked group',
      link: {type: 'doc', id: 'linked'},
      items: [{type: 'doc', id: 'closed-page', label: 'Closed item'}],
    },
  ],
};

export default sidebars;
