// Small in-memory stand-ins for the database models, so tests need no database.
export function fakeModel() {
  const rows = [];
  let nextId = 1;
  // Like MongoDB, a list field matches if it contains the value.
  const matches = (row, query) =>
    Object.entries(query).every(([key, value]) => (Array.isArray(row[key]) ? row[key].includes(value) : row[key] === value));
  const wrap = (data) => ({ emailVerifiedAt: null, ...data, _id: String(nextId++), async save() {} });

  return {
    rows,
    async findOne(query) {
      return rows.find((row) => matches(row, query)) ?? null;
    },
    async find(query) {
      return rows.filter((row) => matches(row, query));
    },
    async findById(id) {
      return rows.find((row) => row._id === id) ?? null;
    },
    async create(data) {
      const row = wrap(data);
      rows.push(row);
      return row;
    },
    async deleteOne(query) {
      const i = rows.findIndex((row) => matches(row, query));
      if (i >= 0) rows.splice(i, 1);
    },
    async findOneAndDelete(query) {
      const i = rows.findIndex((row) => matches(row, query));
      return i >= 0 ? rows.splice(i, 1)[0] : null;
    },
    async deleteMany(query) {
      for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], query)) rows.splice(i, 1);
    },
  };
}