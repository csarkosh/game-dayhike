variable "region" {
  description = <<-EOT
    AWS region the machine runs in. us-east-1 and us-west-2 both offer both
    machine sizes, at the same prices, and are where this account's quota for
    on-demand G instances is set (it is per region). Chosen once: a later
    change is refused (../modules/aws-test-rig-windows/main.tf, terraform_data.region),
    because it would leave the machine, its disk and its schedule billing in
    the old region while Terraform forgot them. To move, `terraform destroy`
    with the old region first.
  EOT
  type        = string
  default     = "us-east-1"

  validation {
    condition     = contains(["us-east-1", "us-west-2"], var.region)
    error_message = "region is us-east-1 or us-west-2, the two regions whose prices (outputs.tf) and G instance quota were checked."
  }
}

variable "availability_zone" {
  description = <<-EOT
    Zone for the subnet and the machine. Null (the default) takes the first
    zone, in name order, that offers both allowed sizes, so a switch of size
    never moves the machine. The zone is fixed once the subnet exists: a later
    change in what AWS offers never moves it, and neither does a change here
    (move it on purpose with
    `terraform apply -replace=module.test_rig.aws_subnet.test_rig`, which
    replaces the machine too).
  EOT
  type        = string
  default     = null
}

variable "instance_type" {
  description = <<-EOT
    g4dn.xlarge (default): 4 vCPUs, 16 GiB, one NVIDIA T4 (Turing, 16 GB).
    g6.xlarge: 4 vCPUs, 16 GiB, one NVIDIA L4 (Ada Lovelace, 24 GB). Both are
    on-demand only. Changing it stops the machine, changes it and starts it,
    keeping the disk; the machine is then left running or stopped as `running`
    says.
  EOT
  type        = string
  default     = "g4dn.xlarge"

  validation {
    condition     = contains(["g4dn.xlarge", "g6.xlarge"], var.instance_type)
    error_message = "instance_type is g4dn.xlarge or g6.xlarge, the two sizes this module's prices and zones were checked for."
  }
}

variable "image_id" {
  description = <<-EOT
    Boot from this image instead of the newest public Windows Server 2025
    image: an image made from this machine once it has been set up (see
    README.md). Null (the default) uses the public image. The machine ignores a
    change here until it is replaced with
    `terraform apply -replace=module.test_rig.aws_instance.test_rig`.
  EOT
  type        = string
  default     = null
}

variable "disk_size_gb" {
  description = <<-EOT
    Size of the gp3 boot disk. A larger size grows the disk in place (Windows'
    partition then needs extending by hand); AWS refuses a smaller one. The
    public Windows Server 2025 image is 30 GB;
    50 leaves room for the NVIDIA driver (0.75 GB download, about 2 GB
    installed), Chrome and its test profiles, Amazon DCV, Node, Git, the
    repository with its LFS objects, and Windows' page file and updates. README.md
    has the estimate.
  EOT
  type        = number
  default     = 50

  validation {
    condition     = var.disk_size_gb >= 30 && floor(var.disk_size_gb) == var.disk_size_gb
    error_message = "disk_size_gb is a whole number of at least 30, the size of the Windows Server 2025 image."
  }
}

variable "rig_count" {
  description = <<-EOT
    How many machines to run, 1 by default. The first is the machine as it has
    always been (the addresses, outputs and password parameter are unchanged);
    the others are copies of it, from the same image and start-up script, in
    the same subnet, with the same identity, each with its own disk and its
    own Chrome, so that a round's experiments run side by side, one an
    experiment (tools/frame-budget/rig/chain.mjs). Every machine starts and
    stops with `running`, carries the same timer and is stopped by the same
    daily backstop. Machine n writes its desktop password to
    `<password_parameter>-n` (the first keeps `<password_parameter>`). Raising
    it creates machines, which is refused while running is false, as a first
    machine is; lowering it destroys the machines above the new count, disks
    and all. The on-demand quota for G instances is 768 vCPUs a region, 4 a
    machine.
  EOT
  type        = number
  default     = 1

  validation {
    condition     = var.rig_count >= 1 && var.rig_count <= 32 && floor(var.rig_count) == var.rig_count
    error_message = "rig_count is a whole number from 1 to 32."
  }
}

variable "running" {
  description = "true runs the machine; false stops it (billing only its disk) without destroying it. An apply that would create or replace the machine is refused while this is false: a new machine must never be stopped before its first-boot set-up has finished."
  type        = bool
  default     = true
}

variable "max_run_hours" {
  description = <<-EOT
    The machine shuts itself down (and so stops) this many hours after each
    boot, so one left running costs at most this many hours. Whole minutes,
    from 0.25 to 24. It reaches the machine as the instance tag
    max-run-minutes, read at every boot: a change is applied to the tag in
    place, never restarts or replaces the machine, and takes effect at its next
    start.
  EOT
  type        = number
  default     = 4

  validation {
    condition     = var.max_run_hours >= 0.25 && var.max_run_hours <= 24 && floor(var.max_run_hours * 60) == var.max_run_hours * 60
    error_message = "max_run_hours is between 0.25 and 24 and makes whole minutes, such as 0.5 or 4."
  }
}

variable "backstop_stop_schedule" {
  description = <<-EOT
    When the daily backstop ends every test machine that still exists, the
    named owners' too, as an EventBridge Scheduler expression in UTC. The
    default, 09:00 UTC, is 02:00 or 01:00 on the US west coast. null (in
    terraform.tfvars; `-var` cannot pass a null) turns the backstop off, and
    session.sh then makes no named rig.
  EOT
  type        = string
  default     = "cron(0 9 * * ? *)"

  validation {
    condition     = var.backstop_stop_schedule == null || can(regex("^(cron|rate)\\(.+\\)$", var.backstop_stop_schedule))
    error_message = "backstop_stop_schedule is null or an EventBridge Scheduler cron(...) or rate(...) expression."
  }
}

variable "desktop_user" {
  description = <<-EOT
    The local, non-administrator Windows account the machine logs on
    automatically at every boot, whose desktop Chrome runs in and which owns
    Amazon DCV's console session. Its password is made on the machine. It is
    written into the start-up script: changing it replaces the machine, which is
    refused while running is false.
  EOT
  type        = string
  default     = "hiker"

  # Windows (New-LocalUser): a user name holds at most 20 characters, none of
  # " / \ [ ] : ; | = , + * ? < > @, and cannot be identical to any other user
  # or group name on the computer, the built-in ones of Windows Server and the
  # SSM Agent's ssm-user included.
  validation {
    condition = can(regex("^[a-z][a-z0-9-]{2,19}$", var.desktop_user)) && !contains([
      "administrator", "guest", "defaultaccount", "wdagutilityaccount", "ssm-user",
      "administrators", "users", "guests", "replicator", "iis_iusrs",
    ], var.desktop_user)
    error_message = "desktop_user is 3 to 20 lowercase letters, digits or hyphens, starting with a letter, and not a built-in account or group name."
  }
}

variable "password_parameter" {
  description = <<-EOT
    Parameter Store name the machine writes the desktop user's password to, as
    a SecureString. Not managed by Terraform, so the password never enters
    state; `terraform destroy` leaves it (README.md says how to delete it). It
    is written into the start-up script: changing it replaces the machine, which is
    refused while running is false.
  EOT
  type        = string
  default     = "/test-rig/desktop-password"

  # Parameter Store: letters, digits and _.- with / between levels; at most
  # fifteen levels; not beginning with "aws" or "ssm" (in any case); at most
  # 1011 characters counting the parameter's ARN prefix, so 900 leaves room
  # for any partition and region.
  validation {
    condition = (
      can(regex("^(/[A-Za-z0-9_.-]+)+$", var.password_parameter)) &&
      !can(regex("^/(?i:aws|ssm)", var.password_parameter)) &&
      length(split("/", var.password_parameter)) - 1 <= 15 &&
      length(var.password_parameter) <= 900
    )
    error_message = "password_parameter is a path such as /test-rig/desktop-password: at most 15 levels and 900 characters, and not beginning with aws or ssm."
  }
}

variable "display_width" {
  description = "Width in pixels of the display DCV gives the console session at start (DCV's console-session-default-layout). Written into the start-up script: changing it replaces the machine, which is refused while running is false."
  type        = number
  default     = 1920

  validation {
    condition     = var.display_width >= 800 && var.display_width <= 4096 && floor(var.display_width) == var.display_width
    error_message = "display_width is a whole number from 800 to 4096, DCV's largest display head."
  }
}

variable "display_height" {
  description = "Height in pixels of the display DCV gives the console session at start. Written into the start-up script: changing it replaces the machine, which is refused while running is false."
  type        = number
  default     = 1080

  validation {
    condition     = var.display_height >= 600 && var.display_height <= 2160 && floor(var.display_height) == var.display_height
    error_message = "display_height is a whole number from 600 to 2160."
  }
}

variable "vpc_cidr" {
  description = "Private address range of the machine's network (and its one subnet). Any unused range works. Changing it replaces the network and the machine, which is refused while running is false."
  type        = string
  default     = "10.70.0.0/24"
}

variable "budget_enabled" {
  description = "Create the monthly budget alert (../modules/aws-test-rig-windows/budget.tf)."
  type        = bool
  default     = false
}

variable "budget_email" {
  description = <<-EOT
    Address the budget alert emails. Needed only with budget_enabled; set it in
    the git-ignored terraform.tfvars, never in a committed file.
  EOT
  type        = string
  default     = null

  validation {
    condition     = var.budget_email == null || can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "budget_email is an email address."
  }
}

variable "monthly_budget_usd" {
  description = <<-EOT
    Monthly amount the budget alerts against, in US dollars. At the default,
    $30, the first alert (80 %, $24) is about twice an ordinary month of four
    three-hour runs ($12.58, or $15.93 on g6.xlarge): reaching it means a
    machine left running for most of a day, or twice the usual use.
  EOT
  type        = number
  default     = 30
}
