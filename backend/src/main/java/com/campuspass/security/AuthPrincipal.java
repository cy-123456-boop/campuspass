package com.campuspass.security;

import java.util.List;

public record AuthPrincipal(Long id, String username, List<String> roles) {
}
