import next from "eslint-config-next";

const config = [
  ...next,
  {
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "TSAsExpression > TSAnyKeyword", message: "No `as any`." },
      ],
    },
  },
];

export default config;
