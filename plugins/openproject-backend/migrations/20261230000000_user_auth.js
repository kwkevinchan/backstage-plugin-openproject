/*
 * Copyright 2026 The backstage-plugin-openproject Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// @ts-check

/**
 * Times are ISO 8601 strings written by the plugin, so that every database
 * returns and orders them the same way.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('user_tokens', table => {
    table.comment('What a user of Backstage may use OpenProject with');
    table.string('instance_name', 255).notNullable();
    table.string('user_entity_ref', 255).notNullable();
    table
      .string('account_name', 255)
      .notNullable()
      .comment('Name of the user in OpenProject');
    table.text('access_token').nullable().comment('Encrypted');
    table.string('access_token_expires_at', 32).nullable();
    table.text('refresh_token').nullable().comment('Encrypted');
    table.string('authorized_at', 32).notNullable();
    table.string('last_used_at', 32).notNullable();
    table
      .string('ended', 16)
      .nullable()
      .comment('expired or disconnected; tokens still here wait to be revoked');
    table.primary(['instance_name', 'user_entity_ref']);
  });

  await knex.schema.createTable('user_auth_states', table => {
    table.comment('Users on their way to OpenProject and back');
    table.string('state', 64).primary();
    table.string('instance_name', 255).notNullable();
    table.string('user_entity_ref', 255).notNullable();
    table.string('code_verifier', 128).notNullable();
    table
      .text('return_to')
      .nullable()
      .comment('Page to go back to; without it the browser uses a popup');
    table.string('expires_at', 32).notNullable();
  });
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTable('user_auth_states');
  await knex.schema.dropTable('user_tokens');
};
