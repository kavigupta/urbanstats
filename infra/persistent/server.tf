resource "openstack_networking_secgroup_v2" "persistent" {
  name = "urbanstats-persistent"
}

resource "openstack_networking_secgroup_rule_v2" "ingress" {
  for_each = {
    ssh   = { protocol = "tcp", port = 22 }
    http  = { protocol = "tcp", port = 80 }
    https = { protocol = "tcp", port = 443 }
    http3 = { protocol = "udp", port = 443 }
  }

  security_group_id = openstack_networking_secgroup_v2.persistent.id
  direction         = "ingress"
  ethertype         = "IPv4"
  protocol          = each.value.protocol
  port_range_min    = each.value.port
  port_range_max    = each.value.port
  remote_ip_prefix  = "0.0.0.0/0"
}

data "openstack_networking_network_v2" "public" {
  name = "IPv4 Public"
}

# Separate from the server so that replacing the server keeps its IP address.
resource "openstack_networking_port_v2" "persistent" {
  name               = "urbanstats-persistent"
  network_id         = data.openstack_networking_network_v2.public.id
  security_group_ids = [openstack_networking_secgroup_v2.persistent.id]

  lifecycle {
    prevent_destroy = true
  }
}

resource "openstack_compute_instance_v2" "persistent" {
  name        = "urbanstats-persistent"
  image_name  = "Debian 13 Cloud"
  flavor_name = "1GB Standard"
  user_data   = file("${path.module}/cloud-init.yml")

  network {
    port = openstack_networking_port_v2.persistent.id
  }

  # The database is on its disk. The image and cloud-init only matter on first boot.
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [image_name, image_id, user_data]
  }
}

output "ip" {
  value = openstack_networking_port_v2.persistent.all_fixed_ips[0]
}
