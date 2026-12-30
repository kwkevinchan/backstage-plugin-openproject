# Settings and accounts of the OpenProject test server. seed.mjs runs this
# inside the container with `rails runner`; a second run changes nothing.
#
# It turns on what a real server needs for the plugins, see README.md.

BOT_TOKEN = "local-development-bot-token".freeze
ADMIN_TOKEN = "local-development-admin-token".freeze
WEBHOOK_SECRET = "local-development-webhook-secret".freeze
OAUTH_CLIENT_ID = "local-development-client".freeze
OAUTH_CLIENT_SECRET = "local-development-client-secret".freeze
# For the people that sign in to connect their account to Backstage.
USER_PASSWORD = "Local-development-1".freeze

# The example projects of OpenProject itself.
Project.where(identifier: %w[demo-project your-scrum-project]).find_each(&:destroy!)

admin = User.admin.active.order(:id).first
admin.update_columns(force_password_change: false)

# Tokens are stored as a hash, so a known value has to be hashed here.
def token!(user, value)
  hashed = Token::API.hash_function(value)
  return if Token::API.exists?(value: hashed)

  Token::API.create!(user:, value: hashed, data: { token_name: "local development" })
end

def user!(login, firstname, lastname, password: "Aa1!#{SecureRandom.hex(16)}")
  User.find_by(login:) || User.new(
    login:, firstname:, lastname:,
    mail: "#{login}@example.com",
    language: "en",
    status: User.statuses[:active],
    # By default nobody signs in with it; the prefix satisfies the rules.
    password:
  ).tap do |user|
    user.password_confirmation = user.password
    user.save!
  end
end

token!(admin, ADMIN_TOKEN)

bot = user!("backstage-bot", "Backstage", "Bot")
token!(bot, BOT_TOKEN)

user!("dana", "Dana", "Miller", password: USER_PASSWORD)
user!("robin", "Robin", "Chen", password: USER_PASSWORD)

Group.find_or_create_by!(name: "Platform team")

# New projects get every type, Bug and Feature included.
TypeVariant.where(is_default_variant: true).update_all(enabled_in_new_projects: true)

# view_project is public: a role made in the web interface has it by itself.
role = ProjectRole.find_or_initialize_by(name: "Backstage bot")
role.permissions = %i[
  view_project
  view_work_packages
  add_work_packages
  edit_work_packages
  add_work_package_comments
  view_time_entries
  add_subprojects
]
role.save!

# What the bot gets in a project that it creates. OpenProject takes only a role
# that also has the last four.
creator_role = ProjectRole.find_or_initialize_by(name: "Backstage bot (own projects)")
creator_role.permissions = role.permissions + %i[
  view_project_attributes
  edit_project_attributes
  view_members
  manage_members
]
creator_role.save!
Setting.new_project_user_role_id = creator_role.id

# Not part of a project role: finds people by their email address, and creates
# projects.
global_role = GlobalRole.find_or_initialize_by(name: "Backstage bot (global)")
global_role.permissions = %i[view_user_email add_project]
global_role.save!
unless Member.exists?(principal: bot, project_id: nil)
  Member.create!(principal: bot, project: nil, roles: [global_role])
end

# One for the development backend and one for the contract tests.
{ "Backstage" => 7007, "Backstage tests" => 7017 }.each do |name, port|
  webhook = Webhooks::Webhook.find_or_initialize_by(name:)
  webhook.update!(
    url: "http://host.docker.internal:#{port}/api/openproject/webhook/default",
    description: "Tells Backstage about changes",
    secret: WEBHOOK_SECRET,
    all_projects: true,
    enabled: true
  )
  webhook.event_names = %w[
    project:created
    project:updated
    work_package:created
    work_package:updated
    work_package_comment:comment
  ]
  webhook.save!
end

# The bot may make the same status changes as a project member.
member = ProjectRole.find_by!(name: "Member")
[role, creator_role].each do |bot_role|
  next if Workflow.exists?(role: bot_role)

  TypeVariant.find_each { |variant| Workflow.copy(variant, member, [variant], [bot_role]) }
end

# Users connect their account through this one, see `userAuth` in README.md.
# One for the development backend and one for the contract tests.
{ "Backstage" => [OAUTH_CLIENT_ID, 7007], "Backstage tests" => ["#{OAUTH_CLIENT_ID}-tests", 7017] }.each do |name, (uid, port)|
  application = Doorkeeper::Application.find_or_initialize_by(uid:)
  application.update!(
    name:,
    owner: admin,
    # Stored as a hash, so a known value has to be hashed here.
    secret: Doorkeeper.config.application_secret_strategy.transform_secret(OAUTH_CLIENT_SECRET),
    redirect_uri: "http://localhost:#{port}/api/openproject/auth/callback",
    scopes: "api_v3",
    confidential: true
  )
end

puts "setup done"
