// React 19 warns about act() unless the test environment says it supports it (react.dev, act).
import { configure } from '@testing-library/react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A busy CI runner can take more than the default second to draw a page that waits on its role and then on its data,
// and a test then fails by chance. The waits end as soon as what they look for is there, so a longer limit costs
// nothing when it is, and what never appears still fails.
configure({ asyncUtilTimeout: 4000 });
