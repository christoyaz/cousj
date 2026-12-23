// osrm.ts (B15 part 3d; 04 §3.1, §3.3.2): the calls, the one retry, the two kinds of fault, and that a fault never
// carries a coordinate. The fake OSRM listens on 127.0.0.1, the only host the functions' tests may reach.
import assert from 'node:assert/strict';
import { OsrmError, osrmClient } from './osrm.ts';

type Reply = { status: number; body: unknown } | 'hang';

async function withOsrm(
  replies: Reply[],
  run: (url: string, paths: string[]) => Promise<void>,
): Promise<void> {
  const paths: string[] = [];
  const server = Deno.serve(
    { hostname: '127.0.0.1', port: 0, onListen: () => {} },
    async (request) => {
      const u = new URL(request.url);
      paths.push(u.pathname + u.search);
      const reply = replies.shift() ?? { status: 500, body: { code: 'Error' } };
      if (reply === 'hang') await new Promise((r) => setTimeout(r, 300));
      const r = reply === 'hang' ? { status: 200, body: { code: 'Ok' } } : reply;
      return Response.json(r.body, { status: r.status });
    },
  );
  try {
    await run(`http://127.0.0.1:${String(server.addr.port)}`, paths);
  } finally {
    await server.shutdown();
  }
}

const routeBody = {
  code: 'Ok',
  routes: [
    {
      distance: 20_300.4,
      duration: 1_199.2,
      legs: [{ distance: 20_300.4, duration: 1_199.2 }],
      geometry: {
        type: 'LineString',
        coordinates: [
          [35.59512, 33.92353],
          [35.58, 33.9],
          [35.5635, 33.8654],
        ],
      },
    },
  ],
};

Deno.test(
  'nearest reads the snap distance; route reads the legs and the line, rounded up',
  async () => {
    await withOsrm(
      [
        { status: 200, body: { code: 'Ok', waypoints: [{ distance: 42.5 }] } },
        { status: 200, body: routeBody },
      ],
      async (url, paths) => {
        const osrm = osrmClient({ url });
        assert.equal(await osrm.nearest([35.59512, 33.92353]), 42.5);
        const route = await osrm.route([
          [35.59512, 33.92353],
          [35.5635, 33.8654],
        ]);
        assert.equal(route.distanceM, 20_300);
        assert.equal(route.durationS, 1_200);
        assert.deepEqual(route.legs, [{ distanceM: 20_300, durationS: 1_200 }]);
        assert.equal(route.line.length, 3);
        assert.equal(paths[0], '/nearest/v1/driving/35.595120,33.923530?number=1');
        assert.match(
          paths[1]!,
          /^\/route\/v1\/driving\/35\.595120,33\.923530;35\.563500,33\.865400\?overview=full&geometries=geojson/,
        );
      },
    );
  },
);

Deno.test('a failed call is tried once more, then the fault is unavailable', async () => {
  await withOsrm(
    [
      { status: 500, body: { code: 'Error' } },
      { status: 200, body: routeBody },
    ],
    async (url) => {
      const route = await osrmClient({ url }).route([
        [35.59512, 33.92353],
        [35.5635, 33.8654],
      ]);
      assert.equal(route.distanceM, 20_300);
    },
  );
  await withOsrm(
    [
      { status: 500, body: {} },
      { status: 502, body: {} },
    ],
    async (url, paths) => {
      await assert.rejects(
        osrmClient({ url }).nearest([35.59512, 33.92353]),
        (e: unknown) =>
          e instanceof OsrmError && e.kind === 'unavailable' && !/35\.|33\./.test(e.message),
      );
      assert.equal(paths.length, 2, 'two attempts, no more');
    },
  );
});

Deno.test('a timeout counts as unavailable', async () => {
  await withOsrm(['hang', 'hang'], async (url) => {
    await assert.rejects(
      osrmClient({ url, timeoutMs: 50 }).nearest([35.59512, 33.92353]),
      (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
    );
  });
});

Deno.test('NoRoute and NoSegment are no_route, at once and without a retry', async () => {
  for (const code of ['NoRoute', 'NoSegment']) {
    await withOsrm([{ status: 400, body: { code } }], async (url, paths) => {
      await assert.rejects(
        osrmClient({ url }).route([
          [35.59512, 33.92353],
          [35.5635, 33.8654],
        ]),
        (e: unknown) => e instanceof OsrmError && e.kind === 'no_route',
      );
      assert.equal(paths.length, 1);
    });
  }
});

Deno.test('an answer of the wrong shape is unavailable', async () => {
  const bad = [
    { code: 'Ok', routes: [] },
    { code: 'Ok', routes: [{ ...routeBody.routes[0], legs: [] }] },
    {
      code: 'Ok',
      routes: [
        {
          ...routeBody.routes[0],
          geometry: {
            type: 'LineString',
            coordinates: [
              [200, 0],
              [0, 0],
            ],
          },
        },
      ],
    },
    { code: 'Ok', routes: [{ ...routeBody.routes[0], distance: -1 }] },
  ];
  for (const body of bad) {
    await withOsrm(
      [
        { status: 200, body },
        { status: 200, body },
      ],
      async (url) => {
        await assert.rejects(
          osrmClient({ url }).route([
            [35.59512, 33.92353],
            [35.5635, 33.8654],
          ]),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
      },
    );
  }
});

Deno.test('no OSRM_URL, or a URL that is not one, is unavailable without a call', async () => {
  for (const url of [undefined, '', 'not a url', 'http://osrm.example.com']) {
    await assert.rejects(
      osrmClient({ url }).nearest([35.59512, 33.92353]),
      (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
    );
  }
});

// B15 pin mode (04 §3.3.1 `pin`, §3.3.6): `snap` reads where OSRM puts the point and how far; `drive` asks for no
// geometry and reads the distance and the time only.
Deno.test('snap reads the snapped point and its distance; drive asks for no geometry', async () => {
  await withOsrm(
    [
      {
        status: 200,
        body: { code: 'Ok', waypoints: [{ distance: 61.4, location: [35.595, 33.9231] }] },
      },
      { status: 200, body: { code: 'Ok', routes: [{ distance: 20_300.4, duration: 1_199.2 }] } },
    ],
    async (url, paths) => {
      const osrm = osrmClient({ url });
      assert.deepEqual(await osrm.snap([35.59512, 33.92353]), {
        distanceM: 61.4,
        point: [35.595, 33.9231],
      });
      assert.deepEqual(
        await osrm.drive([
          [35.59512, 33.92353],
          [35.5635, 33.8654],
        ]),
        { distanceM: 20_300, durationS: 1_200 },
      );
      assert.equal(paths[0], '/nearest/v1/driving/35.595120,33.923530?number=1');
      assert.equal(
        paths[1],
        '/route/v1/driving/35.595120,33.923530;35.563500,33.865400?overview=false&steps=false&annotations=false',
      );
    },
  );
});

Deno.test('snap and drive: a wrong shape is unavailable, NoSegment is no_route', async () => {
  const badSnaps = [
    { code: 'Ok', waypoints: [] },
    { code: 'Ok', waypoints: [{ distance: 3 }] },
    { code: 'Ok', waypoints: [{ distance: 3, location: [200, 0] }] },
    { code: 'Ok', waypoints: [{ distance: -1, location: [35.5, 33.9] }] },
  ];
  for (const body of badSnaps) {
    await withOsrm(
      [
        { status: 200, body },
        { status: 200, body },
      ],
      async (url) => {
        await assert.rejects(
          osrmClient({ url }).snap([35.59512, 33.92353]),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
      },
    );
  }
  for (const body of [
    { code: 'Ok', routes: [] },
    { code: 'Ok', routes: [{ distance: 5 }] },
  ]) {
    await withOsrm(
      [
        { status: 200, body },
        { status: 200, body },
      ],
      async (url) => {
        await assert.rejects(
          osrmClient({ url }).drive([
            [35.59512, 33.92353],
            [35.5635, 33.8654],
          ]),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
      },
    );
  }
  await withOsrm([{ status: 400, body: { code: 'NoSegment' } }], async (url, paths) => {
    await assert.rejects(
      osrmClient({ url }).snap([35.59512, 33.92353]),
      (e: unknown) => e instanceof OsrmError && e.kind === 'no_route',
    );
    assert.equal(paths.length, 1);
  });
});

// B38b (04 §5.6 step 2): `legs` asks for the route through the points with no geometry and reads each leg's time.
Deno.test('legs asks for no geometry and reads every leg, rounded up', async () => {
  await withOsrm(
    [
      {
        status: 200,
        body: {
          code: 'Ok',
          routes: [
            {
              distance: 9_000.2,
              duration: 700.1,
              legs: [
                { distance: 4_000.5, duration: 300.2 },
                { distance: 5_000.1, duration: 399.9 },
              ],
            },
          ],
        },
      },
    ],
    async (url, paths) => {
      const legs = await osrmClient({ url }).legs([
        [35.59512, 33.92353],
        [35.58, 33.9],
        [35.5635, 33.8654],
      ]);
      assert.deepEqual(legs, [
        { distanceM: 4_001, durationS: 301 },
        { distanceM: 5_000, durationS: 400 },
      ]);
      assert.equal(
        paths[0],
        '/route/v1/driving/35.595120,33.923530;35.580000,33.900000;35.563500,33.865400?overview=false&steps=false&annotations=false',
      );
    },
  );
});

Deno.test('legs: a wrong shape is unavailable, NoRoute is no_route at once', async () => {
  const bad = [
    { code: 'Ok', routes: [] },
    { code: 'Ok', routes: [{ distance: 5, duration: 5 }] },
    { code: 'Ok', routes: [{ legs: [{ distance: 5 }] }] },
    { code: 'Ok', routes: [{ legs: [null] }] },
    // two points, two legs: the count is not points - 1
    {
      code: 'Ok',
      routes: [
        {
          legs: [
            { distance: 5, duration: 5 },
            { distance: 5, duration: 5 },
          ],
        },
      ],
    },
    { code: 'Ok', routes: [{ legs: [{ distance: 5, duration: -1 }] }] },
  ];
  for (const body of bad) {
    await withOsrm(
      [
        { status: 200, body },
        { status: 200, body },
      ],
      async (url, paths) => {
        await assert.rejects(
          osrmClient({ url }).legs([
            [35.59512, 33.92353],
            [35.5635, 33.8654],
          ]),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
        // a wrong shape is the answer's fault, not a failed call: no second try
        assert.equal(paths.length, 1);
      },
    );
  }
  await withOsrm([{ status: 400, body: { code: 'NoRoute' } }], async (url, paths) => {
    await assert.rejects(
      osrmClient({ url }).legs([
        [35.59512, 33.92353],
        [35.5635, 33.8654],
      ]),
      (e: unknown) => e instanceof OsrmError && e.kind === 'no_route',
    );
    assert.equal(paths.length, 1);
  });
  // fewer than two points is a fault of the caller, never a request
  await withOsrm([], async (url, paths) => {
    await assert.rejects(osrmClient({ url }).legs([[35.5, 33.9]]), OsrmError);
    assert.equal(paths.length, 0);
  });
});

// table (B30 part 1b; 04 §2.3): one `/table` call from the first point to every other, or from every other to the
// first, with the cell of an unreachable point left null (that candidate drops out, never a fault).
Deno.test(
  'table reads the first point to every other, or every other to it, null where unreachable',
  async () => {
    const points: [number, number][] = [
      [35.6195, 33.979],
      [35.59512, 33.92353],
      [35.5635, 33.8654],
      [35.58, 33.9],
    ];
    await withOsrm(
      [
        {
          status: 200,
          body: {
            code: 'Ok',
            durations: [[0, 120.2, 600.9, null]],
            distances: [[0, 1500.4, 8100.5, null]],
          },
        },
        {
          status: 200,
          body: {
            code: 'Ok',
            durations: [[0], [100.1], [650], [null]],
            distances: [[0], [1400], [8200.2], [null]],
          },
        },
      ],
      async (url, paths) => {
        const osrm = osrmClient({ url });
        assert.deepEqual(await osrm.table(points, 'from_first'), [
          { durationS: 121, distanceM: 1500 },
          { durationS: 601, distanceM: 8101 },
          null,
        ]);
        assert.deepEqual(await osrm.table(points, 'to_first'), [
          { durationS: 101, distanceM: 1400 },
          { durationS: 650, distanceM: 8200 },
          null,
        ]);
        assert.equal(paths.length, 2);
        assert.match(paths[0]!, /^\/table\/v1\/driving\/35\.619500,33\.979000;/);
        assert.match(paths[0]!, /[?&]sources=0(&|$)/);
        assert.match(paths[0]!, /annotations=duration,distance/);
        assert.match(paths[1]!, /[?&]destinations=0(&|$)/);
      },
    );
  },
);

Deno.test(
  'table: a wrong shape is unavailable, a single point is a fault of the caller',
  async () => {
    const points: [number, number][] = [
      [35.6195, 33.979],
      [35.59512, 33.92353],
    ];
    for (const body of [
      { code: 'Ok', durations: [[0]], distances: [[0, 1]] },
      { code: 'Ok', durations: [[0, 'x']], distances: [[0, 1]] },
      { code: 'Ok', durations: [[0, -5]], distances: [[0, 1]] },
      { code: 'Ok' },
    ]) {
      await withOsrm([{ status: 200, body }], async (url, paths) => {
        await assert.rejects(
          osrmClient({ url }).table(points, 'from_first'),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
        assert.equal(paths.length, 1);
      });
    }
    // the other direction wants one cell per row
    for (const body of [
      { code: 'Ok', durations: [[0], [1, 2]], distances: [[0], [1]] },
      { code: 'Ok', durations: [[0, 1]], distances: [[0, 1]] },
      { code: 'Ok', durations: [[0], [1], [2]], distances: [[0], [1], [2]] },
    ]) {
      await withOsrm([{ status: 200, body }], async (url) => {
        await assert.rejects(
          osrmClient({ url }).table(points, 'to_first'),
          (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
        );
      });
    }
    // a pin OSRM cannot snap is its own answer, not a shape fault
    await withOsrm([{ status: 200, body: { code: 'NoSegment' } }], async (url) => {
      await assert.rejects(
        osrmClient({ url }).table(points, 'from_first'),
        (e: unknown) => e instanceof OsrmError && e.kind === 'no_route',
      );
    });
    await withOsrm([], async (url, paths) => {
      await assert.rejects(osrmClient({ url }).table([[35.5, 33.9]], 'from_first'), OsrmError);
      assert.equal(paths.length, 0);
    });
    // no OSRM deployed: every call is unavailable (the search then keeps its estimates)
    await assert.rejects(
      osrmClient({ url: undefined }).table(points, 'to_first'),
      (e: unknown) => e instanceof OsrmError && e.kind === 'unavailable',
    );
  },
);
