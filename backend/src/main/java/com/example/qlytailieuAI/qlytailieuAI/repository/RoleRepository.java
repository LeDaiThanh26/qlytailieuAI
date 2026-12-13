package com.example.qlytailieuAI.qlytailieuAI.repository;

import java.util.Optional;

import com.example.qlytailieuAI.qlytailieuAI.entity.Role;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRepository extends JpaRepository<Role, Integer> {
    Optional<Role> findByNameIgnoreCase(String name);
}
